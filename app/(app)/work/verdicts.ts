"use server";

// A verdict on a Protect flag (ROADMAP.md Phase 13): the protection officer goes through the list
// and says of each flag whether it was right or noise. Checked on the server, kept as a new entry
// every time, and audited.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { SIGNAL_NAME } from "@/lib/engine/rules";
import type { SignalId } from "@/lib/engine/types";
import { can } from "@/lib/guard/roles";
import { VERDICT_LABEL, VERDICTS } from "@/lib/pilot/words";
import { getSession } from "@/lib/session";
import { flagVersion, saveVerdict } from "@/lib/work/verdicts";

export interface VerdictState {
  ok?: boolean;
  error?: string;
}

const Input = z.object({
  weekId: z.string().regex(/^\d{4}-W\d{2}$/),
  code: z.string().min(1).max(64),
  signalId: z.string().regex(/^P\d{1,2}$/),
  verdict: z.enum(VERDICTS),
  note: z.string().trim().max(1000).optional(),
});

export async function judgeFlag(_: VerdictState, form: FormData): Promise<VerdictState> {
  const session = await getSession();
  if (!session) return { error: "That could not be saved. Reload and try again." };
  // Judging a flag means reading its reason and working the list: a protection officer, or an operator admin.
  if (!can(session.member.roles, "protect.work") || !can(session.member.roles, "protect.reasons")) {
    const why = session.readOnly ? "This operator is read-only, so no verdict is recorded." : "Your role does not judge flags on the Protect list.";
    await logRefused(session, why);
    return { error: why };
  }
  const input = Input.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Choose right, noise or not sure." };
  const { weekId, code, signalId, verdict } = input.data;
  const note = input.data.note ? input.data.note : null;
  const version = await flagVersion(session.org.id, weekId, code, signalId);
  if (version === null) return { error: "That flag is not on the Protect list for that week." };

  await saveVerdict({ orgId: session.org.id, weekId, code, signalId, verdict, note, version, member: session.member, now: getClock().now() });
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "flag.judged", subject: { type: "player", id: code },
    reason: `${SIGNAL_NAME[signalId as SignalId] ?? signalId}: ${VERDICT_LABEL[verdict].toLowerCase()}.${note ? ` ${note}` : ""}`,
    meta: { weekId, signalId, verdict, ruleSetVersion: version },
  });
  for (const path of ["/protect", "/rules", `/players/${code}`]) revalidatePath(path);
  return { ok: true };
}

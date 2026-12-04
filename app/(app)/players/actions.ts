"use server";

import { revalidatePath } from "next/cache";
import { getClock } from "@/lib/clock";
import { logRefused } from "@/lib/audit/logAccess";
import { can } from "@/lib/guard/roles";
import { logScored } from "@/lib/import/flow";
import { rebuildModel } from "@/lib/model/rebuild";
import { runRecentWeeks } from "@/lib/run/run";
import { getSession } from "@/lib/session";

/**
 * Brings the player model up to date after an import whose rebuild did not finish, and scores
 * the recent weeks again, as the import itself would have. Operator admin only.
 */
export async function bringUpToDate(): Promise<void> {
  const session = await getSession();
  if (!session) return;
  if (!can(session.member.roles, "imports.run")) {
    await logRefused(session, "Your role does not bring the player model up to date.");
    return;
  }
  await rebuildModel(session.org.id);
  const runs = await runRecentWeeks(session.org.id, getClock().now());
  await logScored({ orgId: session.org.id, member: session.member }, runs, "Brought up to date by hand");
  revalidatePath("/", "layout");
}

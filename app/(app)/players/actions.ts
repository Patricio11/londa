"use server";

import { revalidatePath } from "next/cache";
import { logRefused } from "@/lib/audit/logAccess";
import { can } from "@/lib/guard/roles";
import { requestModelUpdate } from "@/lib/jobs/request";
import { getSession } from "@/lib/session";

/**
 * Brings the player model up to date after an import whose rebuild did not finish, and scores
 * the recent weeks again, as the import itself would have. Operator admin only. The work is
 * queued, and done by the worker.
 */
export async function bringUpToDate(): Promise<void> {
  const session = await getSession();
  if (!session) return;
  if (!can(session.member.roles, "imports.run")) {
    await logRefused(session, "Your role does not bring the player model up to date.");
    return;
  }
  // In the background: the page shows how far it has got (Phase 11).
  await requestModelUpdate({ orgId: session.org.id, member: session.member });
  revalidatePath("/", "layout");
}

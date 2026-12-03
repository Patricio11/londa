"use server";

import { revalidatePath } from "next/cache";
import { can } from "@/lib/guard/roles";
import { rebuildModel } from "@/lib/model/rebuild";
import { getSession } from "@/lib/session";

/** Brings the player model up to date after an import whose rebuild did not finish. Operator admin only. */
export async function bringUpToDate(): Promise<void> {
  const session = await getSession();
  if (!session || !can(session.member.roles, "imports.run")) return;
  await rebuildModel(session.org.id);
  revalidatePath("/players");
}

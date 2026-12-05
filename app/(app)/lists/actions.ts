"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAiFiltersOn } from "@/db/queries/orgs";
import { askFilters, type Asked } from "@/lib/ai/filters";
import { aiConfig } from "@/lib/integrations/store";
import { getPromo } from "@/lib/guard/promo-store";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { can } from "@/lib/guard/roles";
import { parseFilters } from "@/lib/lists/build";
import { saveList } from "@/lib/lists/saved";
import { getSession } from "@/lib/session";

export interface SaveState {
  error?: string;
}

const Input = z.object({ name: z.string().trim().min(1).max(80), source: z.string().optional(), product: z.string().optional(), level: z.string().optional() });

/** Saves a promo list. Only the name and the filters are taken from the form: the list itself is built again here. */
export async function saveListAction(_: SaveState, form: FormData): Promise<SaveState> {
  const session = await getSession();
  if (!session) return { error: "That could not be saved. Reload and try again." };
  if (!can(session.member.roles, "lists.build_and_export")) {
    await logRefused(session, "Your role does not build promo lists.");
    return { error: "Your role does not build promo lists." };
  }
  const input = Input.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Give the list a name, so it can be found again." };
  const promo = await getPromo(session.org.id);
  const asked = parseFilters(input.data, promo);
  if (asked.refusedProduct) {
    await logRefused(session, `A promo list for ${asked.refusedProduct.product} was refused. ${asked.refusedProduct.why}`, undefined, { refused: "promo_product", product: asked.refusedProduct.id });
    return { error: asked.refusedProduct.why };
  }
  const result = await saveList({
    orgId: session.org.id, member: session.member, name: input.data.name, filters: asked, now: getClock().now(),
  });
  if (!result.ok) return { error: result.error };
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "list.saved", subject: { type: "promo_list", id: result.id },
    meta: { name: input.data.name, filters: asked },
  });
  revalidatePath("/lists");
  redirect(`/lists/${result.id}`);
}

/**
 * A question in plain words, turned into the builder's filters. Only the question leaves: no
 * list is built here and no player is read. Refused unless the operator has switched it on.
 */
export async function askFiltersAction(question: string): Promise<Asked> {
  const session = await getSession();
  if (!session) return { ok: false, error: "That could not be done. Reload and try again." };
  if (!can(session.member.roles, "lists.build_and_export")) {
    await logRefused(session, "Your role does not build promo lists.");
    return { ok: false, error: "Your role does not build promo lists." };
  }
  const model = await aiConfig();
  if (!model || !(await getAiFiltersOn(session.org.id))) return { ok: false, error: "Plain-language filters are switched off." };
  // The demo is open to anyone without signing in, and each question to a real model is paid for.
  if (session.demo && model.provider !== "fake") {
    await logRefused(session, "The assistant is not part of the demo.");
    return { ok: false, error: "The assistant is not part of the demo. Sign in with an account to use it." };
  }
  const answer = await askFilters(question, model, await getPromo(session.org.id));
  // What was sent out is kept: the words, and what came back.
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "assistant.asked", subject: { type: "setting", id: "Plain-language filters" },
    reason: String(question ?? "").trim().slice(0, 300), meta: answer.ok ? { filters: answer.filters, understood: answer.understood } : { failed: answer.error },
  });
  return answer;
}

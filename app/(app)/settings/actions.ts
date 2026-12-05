"use server";

// What the operator promotes (ROADMAP.md Phase 10A.6). An operator admin switches products on and
// off, and asks the platform owner for the ones that need a grant. Each step is written to the
// audit log, and so is each refusal.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { WorkState } from "@/app/(app)/work/actions";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { isProduct, PRODUCT_LABEL, type Product } from "@/lib/engine/products";
import { getPromo, revokePromo, switchPromo } from "@/lib/guard/promo-store";
import { needsGrant, PROMO_PRODUCTS } from "@/lib/guard/promoted";
import { can } from "@/lib/guard/roles";
import { askPlatform, REQUEST_KIND_LABEL } from "@/lib/platform/requests";
import { requestPrune } from "@/lib/jobs/request";
import { decideToPrune, getReport, lookForPast } from "@/lib/retention/retention";
import { refusedInSupport } from "@/lib/support/refuse";
import { getSession } from "@/lib/session";

const FAILED = "That could not be done. Reload and try again.";
const ProductField = z.string().refine((p): p is Product => isProduct(p) && PROMO_PRODUCTS.includes(p), "That is not a product a promotion can be for.");
const SwitchInput = z.object({ product: ProductField, on: z.enum(["true", "false"]) });
const AskInput = z.object({ product: ProductField, note: z.string().trim().min(10, "Write a note of at least 10 characters saying why.").max(1000, "Keep the note under 1,000 characters.") });
const RevokeInput = z.object({ orgId: z.string().uuid(), product: ProductField, note: z.string().trim().min(10, "Write a note of at least 10 characters saying why.").max(1000) });

const subject = (p: Product) => ({ type: "promotion", id: PRODUCT_LABEL[p] });

/** An operator admin switches one product on or off for promotion. */
export async function switchPromoAction(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: FAILED };
  if (!can(session.member.roles, "team_and_settings.manage")) {
    await logRefused(session, "Only an operator admin chooses what is promoted.");
    return { error: "Only an operator admin chooses what is promoted." };
  }
  const input = SwitchInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: input.error.issues[0]?.message ?? FAILED };
  const product = input.data.product as Product;
  const on = input.data.on === "true";
  const done = await switchPromo(session.org.id, product, on);
  if (!done.ok) {
    await logRefused(session, `Promoting ${PRODUCT_LABEL[product]} was refused: it needs the platform owner's grant.`, subject(product), { refused: "promo_switch", product });
    return { error: done.error };
  }
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "settings.changed", subject: subject(product),
    reason: `${PRODUCT_LABEL[product]} switched ${on ? "on" : "off"} for promotion`,
    meta: { setting: "promo_products", product, on, before: done.before.on, after: done.after.on },
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** An operator admin asks the platform owner to allow promoting a product that needs a grant. */
export async function askPromoteAction(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: FAILED };
  if (!can(session.member.roles, "team_and_settings.manage")) {
    await logRefused(session, "Only an operator admin asks to promote a product.");
    return { error: "Only an operator admin asks to promote a product." };
  }
  const support = await refusedInSupport(session, "ask the platform owner for anything");
  if (support) return { error: support };
  const input = AskInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: input.error.issues[0]?.message ?? FAILED };
  const product = input.data.product as Product;
  if (!needsGrant(product)) return { error: "This product needs no grant: switch it on." };
  if ((await getPromo(session.org.id)).granted.includes(product)) return { error: "This product is already granted: switch it on." };
  const asked = await askPlatform({ orgId: session.org.id, kind: "promote_product", subject: product, note: input.data.note, member: session.member, now: getClock().now() });
  if (!asked.ok) return { error: asked.error };
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "request.made", subject: subject(product), reason: input.data.note,
    meta: { requestId: asked.request.id, kind: "promote_product", what: REQUEST_KIND_LABEL.promote_product, product },
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** The platform owner takes a grant back. The product is switched off with it. */
export async function revokePromoteAction(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: FAILED };
  if (!can(session.member.roles, "platform.requests")) {
    await logRefused(session, "Only the platform owner takes back a grant.");
    return { error: "Only the platform owner takes back a grant." };
  }
  const input = RevokeInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: input.error.issues[0]?.message ?? FAILED };
  // The demo's platform owner acts only on the sample operator.
  if (session.org.kind !== "platform" && input.data.orgId !== session.org.id) return { error: FAILED };
  const product = input.data.product as Product;
  const done = await revokePromo(input.data.orgId, product);
  if (!done.ok) return { error: done.error };
  for (const orgId of new Set([input.data.orgId, session.org.id])) {
    await logAccess({
      orgId, actor: session.member, action: "settings.changed", subject: subject(product), reason: input.data.note,
      meta: { setting: "promo_products", product, granted: false, before: done.before, after: done.after },
    });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const PruneInput = z.object({ report: z.string().uuid(), note: z.string().trim().min(10, "Write a note of at least 10 characters: who agreed these rows can go.").max(1000) });

/** Looks now for raw rows past the agreed period and writes the report. Deletes nothing. */
export async function checkRetentionAction(): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: FAILED };
  if (!can(session.member.roles, "team_and_settings.manage")) {
    await logRefused(session, "Only an operator admin looks after the retention period.");
    return { error: "Only an operator admin looks after the retention period." };
  }
  const looked = await lookForPast(session.org.id, session.member);
  revalidatePath("/settings");
  if (looked.kind === "no_period") return { error: "No period is recorded yet. The platform owner records it from your agreement with Londa." };
  if (looked.kind === "busy") return { error: "Rows are being deleted now." };
  return { ok: true };
}

/** The admin's decision that the reported rows go. Recorded by name, then done in the background. */
export async function pruneAction(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: FAILED };
  if (!can(session.member.roles, "team_and_settings.manage")) {
    await logRefused(session, "Only an operator admin deletes rows past the retention period.");
    return { error: "Only an operator admin deletes rows past the retention period." };
  }
  const support = await refusedInSupport(session, "decide that rows are deleted");
  if (support) return { error: support };
  if (session.demo) {
    await logRefused(session, "The demo deletes nothing.");
    return { error: "The demo deletes nothing. Sign in with an account to delete rows past the period." };
  }
  const input = PruneInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: input.error.issues[0]?.message ?? FAILED };
  const taken = await decideToPrune(session.org.id, input.data.report, session.member, input.data.note);
  // Decided already and then interrupted for good: the same decision is carried on, not made twice.
  if (!taken && (await getReport(session.org.id, input.data.report))?.status !== "deleting") return { error: "That report is no longer waiting. Reload to see the newest." };
  await requestPrune({ orgId: session.org.id, member: session.member }, input.data.report);
  revalidatePath("/settings");
  return { ok: true };
}

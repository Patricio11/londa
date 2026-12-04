// The operator's promoted products, read from and written to the database (Phase 10A.6). Every
// change is made by a server action that writes the audit log.

import { sql } from "@/db/client";
import type { Product } from "@/lib/engine/products";
import { needsGrant, type PromoSettings, readPromo } from "@/lib/guard/promoted";

export async function getPromo(orgId: string): Promise<PromoSettings> {
  const [row] = await sql<Array<{ promo_products: unknown }>>`select promo_products from orgs where id = ${orgId}`;
  return readPromo(fromJson(row?.promo_products));
}

/** A jsonb value as the driver hands it back: parsed, or as text. */
export const fromJson = (v: unknown): unknown => (typeof v === "string" ? JSON.parse(v) : v);

async function save(orgId: string, next: PromoSettings): Promise<PromoSettings> {
  const clean = readPromo(next);
  // Text with a cast: drizzle replaces the driver's json serialiser, so sql.json() cannot be used here.
  await sql`update orgs set promo_products = ${JSON.stringify(clean)}::jsonb where id = ${orgId}`;
  return clean;
}

export type PromoChange = { ok: true; before: PromoSettings; after: PromoSettings } | { ok: false; error: string };

/** Switches one product on or off. A product that needs a grant cannot be switched on without one. */
export async function switchPromo(orgId: string, product: Product, on: boolean): Promise<PromoChange> {
  const before = await getPromo(orgId);
  if (on && needsGrant(product) && !before.granted.includes(product)) {
    return { ok: false, error: "This product is promoted only after the platform owner grants it. Ask for it first." };
  }
  const after = await save(orgId, { ...before, on: on ? [...before.on, product] : before.on.filter((p) => p !== product) });
  return { ok: true, before, after };
}

/** The platform owner's grant. It does not switch the product on: the operator does that. */
export async function grantPromo(orgId: string, product: Product): Promise<PromoSettings> {
  const before = await getPromo(orgId);
  return save(orgId, { ...before, granted: [...before.granted, product] });
}

/** A grant taken back also switches the product off. */
export async function revokePromo(orgId: string, product: Product): Promise<PromoChange> {
  const before = await getPromo(orgId);
  if (!before.granted.includes(product)) return { ok: false, error: "That product was not granted." };
  const after = await save(orgId, { on: before.on.filter((p) => p !== product), granted: before.granted.filter((p) => p !== product) });
  return { ok: true, before, after };
}

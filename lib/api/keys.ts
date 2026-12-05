// Keys an operator's own systems show to Londa (its CRM, its bonus engine). A key names its
// operator and carries a secret: "londa_<the operator, 32 characters>_<the secret>". Only the
// SHA-256 of the whole key is kept, so a key is shown once, when it is made, and never again.

import { createHash, randomBytes } from "node:crypto";
import { sql } from "@/db/client";
import { inOrg } from "@/db/context";

export interface ApiKey {
  id: string;
  name: string;
  /** The last four characters, to tell keys apart. */
  hint: string;
  createdAt: Date;
  createdBy: string;
  lastUsedAt: Date | null;
  asked: number;
  revokedAt: Date | null;
  revokedBy: string | null;
}

interface Row {
  id: string; name: string; hint: string; created_at: string; created_by_label: string; last_used_at: string | null; asked: string | number; revoked_at: string | null; revoked_by_label: string | null;
}

const toKey = (r: Row): ApiKey => ({
  id: r.id, name: r.name, hint: r.hint, createdAt: new Date(r.created_at), createdBy: r.created_by_label,
  lastUsedAt: r.last_used_at ? new Date(r.last_used_at) : null, asked: Number(r.asked), revokedAt: r.revoked_at ? new Date(r.revoked_at) : null, revokedBy: r.revoked_by_label,
});

export const MAX_KEYS = 10;
const SHAPE = /^londa_([0-9a-f]{32})_([A-Za-z0-9_-]{43})$/;
const hashOf = (key: string): string => createHash("sha256").update(key, "utf8").digest("hex");
const orgOf = (hex: string): string => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;

/** The operator a key says it belongs to, when it has the shape of a key at all. Proves nothing by itself. */
export function readKey(key: string): { orgId: string } | null {
  const m = SHAPE.exec(key.trim());
  return m ? { orgId: orgOf(m[1]!) } : null;
}

export async function listKeys(orgId: string): Promise<ApiKey[]> {
  const rows = await sql<Row[]>`select * from api_keys where org_id = ${orgId} order by revoked_at is not null, created_at desc`;
  return rows.map(toKey);
}

/** Makes a key. The return value is the only time the key itself exists outside the caller's hands. */
export async function makeKey(orgId: string, name: string, by: string, now: Date): Promise<{ key: string; id: string }> {
  const key = `londa_${orgId.replace(/-/g, "")}_${randomBytes(32).toString("base64url")}`;
  const [row] = await sql<Array<{ id: string }>>`
    insert into api_keys (org_id, name, hint, hash, created_at, created_by_label)
    values (${orgId}, ${name}, ${key.slice(-4)}, ${hashOf(key)}, ${now.toISOString()}::timestamptz, ${by}) returning id`;
  return { key, id: row!.id };
}

/** Revokes a key. It stops working at once and cannot be brought back. */
export async function revokeKey(orgId: string, id: string, by: string, now: Date): Promise<ApiKey | null> {
  const rows = await sql<Row[]>`
    update api_keys set revoked_at = ${now.toISOString()}::timestamptz, revoked_by_label = ${by}
    where org_id = ${orgId} and id = ${id}::uuid and revoked_at is null returning *`;
  return rows[0] ? toKey(rows[0]) : null;
}

export type Shown =
  | { ok: true; orgId: string; key: ApiKey }
  /** `orgId` is set when the key is a real one of that operator that has been revoked, or the operator is not active: the refusal is then written to its audit log. */
  | { ok: false; why: "not_a_key" | "unknown" | "revoked" | "operator_not_active"; orgId?: string; name?: string };

/** Who a shown key is. The lookup runs as the operator the key names, so one operator's key can never open another's rows. */
export async function whoIs(shown: string): Promise<Shown> {
  const read = readKey(shown);
  if (!read) return { ok: false, why: "not_a_key" };
  return inOrg(read.orgId, async (): Promise<Shown> => {
    const [row] = await sql<Row[]>`select * from api_keys where org_id = ${read.orgId} and hash = ${hashOf(shown.trim())}`;
    if (!row) return { ok: false, why: "unknown" };
    const key = toKey(row);
    if (key.revokedAt) return { ok: false, why: "revoked", orgId: read.orgId, name: key.name };
    const [org] = await sql<Array<{ status: string; kind: string }>>`select status, kind from orgs where id = ${read.orgId}`;
    if (org?.kind !== "operator" || org.status !== "active") return { ok: false, why: "operator_not_active", orgId: read.orgId, name: key.name };
    return { ok: true, orgId: read.orgId, key };
  });
}

/** Notes that a key asked `n` questions just now. */
export async function noteUse(orgId: string, id: string, n: number, now: Date): Promise<void> {
  await sql`update api_keys set last_used_at = ${now.toISOString()}::timestamptz, asked = asked + ${n} where org_id = ${orgId} and id = ${id}::uuid`;
}

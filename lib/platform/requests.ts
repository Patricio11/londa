// What an operator asks of the platform owner, and what the platform owner decides. Each kind
// is something Londa will not let an operator do alone, because it changes a record others rely
// on. Asking, granting, declining and withdrawing are each written to the audit log by the
// server actions that call these.

import { randomBytes } from "node:crypto";
import { sql } from "@/db/client";
import { isProduct } from "@/lib/engine/products";
import { needsGrant, readPromo } from "@/lib/guard/promoted";
import { fromJson } from "@/lib/guard/promo-store";
import { weekAt } from "@/lib/week";

export type RequestKind = "reopen_week" | "reissue_pack" | "promote_product" | "connector";
export type RequestStatus = "pending" | "granted" | "declined" | "withdrawn";

export const REQUEST_KIND_LABEL: Record<RequestKind, string> = {
  reopen_week: "Reopen a frozen week",
  reissue_pack: "Re-issue a signed pack",
  promote_product: "Promote a product that needs a grant",
  connector: "Set up a connector",
};

export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  pending: "Waiting for the platform owner",
  granted: "Granted",
  declined: "Declined",
  withdrawn: "Withdrawn",
};

export interface PlatformRequest {
  id: string;
  orgId: string;
  orgName: string;
  kind: RequestKind;
  subject: string;
  note: string;
  askedById: string;
  askedBy: string;
  askedAt: Date;
  status: RequestStatus;
  decidedBy: string | null;
  decidedAt: Date | null;
  decisionNote: string | null;
}

interface Row {
  id: string; org_id: string; org_name: string; kind: RequestKind; subject: string; note: string; asked_by_member_id: string; asked_by_label: string;
  asked_at: string; status: RequestStatus; decided_by_label: string | null; decided_at: string | null; decision_note: string | null;
}

const toRequest = (r: Row): PlatformRequest => ({
  id: r.id, orgId: r.org_id, orgName: r.org_name, kind: r.kind, subject: r.subject, note: r.note, askedById: r.asked_by_member_id, askedBy: r.asked_by_label,
  askedAt: new Date(r.asked_at), status: r.status, decidedBy: r.decided_by_label, decidedAt: r.decided_at ? new Date(r.decided_at) : null, decisionNote: r.decision_note,
});

/** Every request, waiting ones first, then newest first: one operator's, or every operator's for the platform owner (orgId null). */
export async function listRequests(orgId: string | null): Promise<PlatformRequest[]> {
  const rows = await sql<Row[]>`
    select r.*, o.name as org_name from platform_requests r join orgs o on o.id = r.org_id
    where (${orgId}::uuid is null or r.org_id = ${orgId}::uuid)
    order by (r.status = 'pending') desc, r.asked_at desc, r.id`;
  return rows.map(toRequest);
}

/** The newest request about one week or month, whatever its state. */
export async function latestRequestFor(orgId: string, kind: RequestKind, subject: string): Promise<PlatformRequest | null> {
  const [row] = await sql<Row[]>`
    select r.*, o.name as org_name from platform_requests r join orgs o on o.id = r.org_id
    where r.org_id = ${orgId} and r.kind = ${kind} and r.subject = ${subject} order by r.asked_at desc, r.id desc limit 1`;
  return row ? toRequest(row) : null;
}

type Outcome = { ok: true; request: PlatformRequest } | { ok: false; error: string };

export async function askPlatform(o: { orgId: string; kind: RequestKind; subject: string; note: string; member: { id: string; displayName: string }; now: Date }): Promise<Outcome> {
  return (await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`londa.request.${o.orgId}.${o.kind}.${o.subject}`}))`;
    const [waiting] = await tx`select id from platform_requests where org_id = ${o.orgId} and kind = ${o.kind} and subject = ${o.subject} and status = 'pending'`;
    if (waiting) return { ok: false as const, error: "This has already been asked and is waiting for the platform owner." };
    const [made] = await tx<Row[]>`
      insert into platform_requests (org_id, kind, subject, note, asked_by_member_id, asked_by_label, asked_at, status)
      values (${o.orgId}, ${o.kind}, ${o.subject}, ${o.note}, ${o.member.id}, ${o.member.displayName}, ${o.now.toISOString()}::timestamptz, 'pending')
      returning *, ''::text as org_name`;
    return { ok: true as const, request: toRequest(made!) };
  })) as Outcome;
}

/** The end of the calendar week `now` is in: a reopened week may be scored again until then. */
export function reopenUntil(now: Date): Date {
  return weekAt(now).end;
}

/** Is a week reopened at this moment? */
export function isReopened(reopenedUntil: Date | null, now: Date): boolean {
  return reopenedUntil !== null && now.getTime() < reopenedUntil.getTime();
}

/**
 * Decides a pending request. Granting a reopened week sets how long it stays open. Granting a
 * re-issue keeps the signed document exactly as it was, for good, and makes the pack a draft again.
 */
/** `onlyOrgId`: the demo's platform owner decides only the sample operator's requests. */
export async function decideRequest(o: { id: string; grant: boolean; note: string; member: { id: string; displayName: string }; now: Date; onlyOrgId?: string }): Promise<Outcome> {
  if (!/^[0-9a-f-]{36}$/i.test(o.id)) return { ok: false, error: "There is no such request." };
  return (await sql.begin(async (tx) => {
    const [row] = await tx<Row[]>`select r.*, o.name as org_name from platform_requests r join orgs o on o.id = r.org_id where r.id = ${o.id} for update of r`;
    if (!row || (o.onlyOrgId && row.org_id !== o.onlyOrgId)) return { ok: false as const, error: "There is no such request." };
    if (row.status !== "pending") return { ok: false as const, error: "This request has already been decided or withdrawn." };
    if (o.grant && row.kind === "reopen_week") {
      const done = await tx`update runs set reopened_until = ${reopenUntil(o.now).toISOString()}::timestamptz where org_id = ${row.org_id} and week_id = ${row.subject} returning id`;
      if (done.length === 0) return { ok: false as const, error: "That week has no lists to reopen." };
    }
    if (o.grant && row.kind === "reissue_pack") {
      const [pack] = await tx<Array<{ id: string; html: string | null; hash: string | null; signed_by_label: string | null; signed_at: string | null; audit_entries: number | null; audit_seal: string | null }>>`
        select id, html, hash, signed_by_label, signed_at, audit_entries, audit_seal from packs where org_id = ${row.org_id} and month = ${row.subject} for update`;
      if (!pack?.hash || !pack.html || !pack.signed_at) return { ok: false as const, error: "That pack is not signed, so there is nothing to re-issue." };
      await tx`
        insert into pack_issues (org_id, month, html, hash, signed_by_label, signed_at, audit_entries, audit_seal, superseded_at, request_id)
        values (${row.org_id}, ${row.subject}, ${pack.html}, ${pack.hash}, ${pack.signed_by_label ?? ""}, ${pack.signed_at}::timestamptz,
                ${pack.audit_entries}::int, ${pack.audit_seal}::text, ${o.now.toISOString()}::timestamptz, ${row.id})`;
      await tx`
        update packs set html = null, hash = null, signed_by_member_id = null, signed_by_label = null, signed_at = null, audit_entries = null, audit_seal = null
        where id = ${pack.id}`;
    }
    if (o.grant && row.kind === "promote_product") {
      // Granting lets the operator switch the product on. It does not switch it on.
      if (!isProduct(row.subject) || !needsGrant(row.subject)) return { ok: false as const, error: "That product does not need a grant." };
      const [org] = await tx<Array<{ promo_products: unknown }>>`select promo_products from orgs where id = ${row.org_id} for update`;
      const now = readPromo(fromJson(org?.promo_products));
      const next = readPromo({ ...now, granted: [...now.granted, row.subject] });
      await tx`update orgs set promo_products = ${JSON.stringify(next)}::jsonb where id = ${row.org_id}`;
    }
    if (o.grant && row.kind === "connector") {
      // Granting makes the connector. Its folder and key (a drop) or its server's details (a pull) are set afterwards.
      if (row.subject !== "drop" && row.subject !== "pull") return { ok: false as const, error: "That is not a kind of connector." };
      await tx`
        insert into connectors (org_id, kind, name, drop_account, folder, port, created_at, created_by_label)
        values (${row.org_id}, ${row.subject}, ${row.subject === "drop" ? "Drop folder" : "Our server"},
                ${row.subject === "drop" ? `d-${randomBytes(8).toString("hex").slice(0, 12)}` : null}, ${row.subject === "pull" ? "/" : null}, ${row.subject === "pull" ? 22 : null},
                ${o.now.toISOString()}::timestamptz, ${o.member.displayName})`;
    }
    const [decided] = await tx<Row[]>`
      update platform_requests set status = ${o.grant ? "granted" : "declined"}, decided_by_member_id = ${o.member.id}, decided_by_label = ${o.member.displayName},
        decided_at = ${o.now.toISOString()}::timestamptz, decision_note = ${o.note}
      where id = ${row.id} returning *, ${row.org_name}::text as org_name`;
    return { ok: true as const, request: toRequest(decided!) };
  })) as Outcome;
}

export async function withdrawRequest(o: { id: string; orgId: string; member: { id: string }; now: Date }): Promise<Outcome> {
  if (!/^[0-9a-f-]{36}$/i.test(o.id)) return { ok: false, error: "There is no such request." };
  const [row] = await sql<Row[]>`
    update platform_requests set status = 'withdrawn', decided_at = ${o.now.toISOString()}::timestamptz
    where id = ${o.id} and org_id = ${o.orgId} and status = 'pending' and asked_by_member_id = ${o.member.id}
    returning *, ''::text as org_name`;
  return row ? { ok: true, request: toRequest(row) } : { ok: false, error: "Only the person who asked can withdraw a request, and only while it is waiting." };
}

export interface PackIssue {
  id: string;
  hash: string;
  signedBy: string;
  signedAt: Date;
  supersededAt: Date;
}

/** Signed versions of a month's pack that were re-issued, newest first. */
export async function packIssues(orgId: string, month: string): Promise<PackIssue[]> {
  const rows = await sql<Array<{ id: string; hash: string; signed_by_label: string; signed_at: string; superseded_at: string }>>`
    select id, hash, signed_by_label, signed_at, superseded_at from pack_issues where org_id = ${orgId} and month = ${month} order by superseded_at desc`;
  return rows.map((r) => ({ id: r.id, hash: r.hash, signedBy: r.signed_by_label, signedAt: new Date(r.signed_at), supersededAt: new Date(r.superseded_at) }));
}

/** One re-issued document, as it was signed. */
export async function packIssueHtml(orgId: string, month: string, id: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await sql<Array<{ html: string }>>`select html from pack_issues where org_id = ${orgId} and month = ${month} and id = ${id}`;
  return row?.html ?? null;
}

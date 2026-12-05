// The connectors as they are kept, and the record of every file one saw. Queries only: what a
// connector does is in look.ts and tick.ts.

import { randomBytes } from "node:crypto";
import { sql } from "@/db/client";
import { readSchedule, type ConnectorKind, type Schedule } from "@/lib/connectors/schedule";
import { openSecret } from "@/lib/secrets";

export interface Connector {
  id: string;
  orgId: string;
  kind: ConnectorKind;
  name: string;
  dropAccount: string | null;
  publicKey: string | null;
  provisionedAt: Date | null;
  host: string | null;
  port: number | null;
  username: string | null;
  folder: string | null;
  auth: "password" | "key" | null;
  hasSecret: boolean;
  secretHint: string | null;
  hostKey: string | null;
  testedAt: Date | null;
  on: boolean;
  switchedAt: Date | null;
  switchedBy: string | null;
  schedule: Schedule;
  nextLookAt: Date | null;
  lastLookAt: Date | null;
  lastLookOk: boolean | null;
  lastLookMessage: string | null;
  failingSince: Date | null;
  dueChecked: Date | null;
  missing: string[];
  createdAt: Date;
  createdBy: string;
  removedAt: Date | null;
}

interface Row {
  id: string; org_id: string; kind: ConnectorKind; name: string; drop_account: string | null; public_key: string | null; provisioned_at: Date | null;
  host: string | null; port: number | null; username: string | null; folder: string | null; auth: "password" | "key" | null; secret_cipher: string | null;
  secret_hint: string | null; host_key: string | null; tested_at: Date | null; on: boolean; switched_at: Date | null; switched_by_label: string | null;
  schedule: unknown; next_look_at: Date | null; last_look_at: Date | null; last_look_ok: boolean | null; last_look_message: string | null;
  failing_since: Date | null; due_checked: Date | null; missing: string[]; created_at: Date; created_by_label: string; removed_at: Date | null;
}

const when = (v: Date | string | null): Date | null => (v ? new Date(v) : null);
const json = (v: unknown): unknown => (typeof v === "string" ? JSON.parse(v) : v);

const toConnector = (r: Row): Connector => ({
  id: r.id, orgId: r.org_id, kind: r.kind, name: r.name, dropAccount: r.drop_account, publicKey: r.public_key, provisionedAt: when(r.provisioned_at),
  host: r.host, port: r.port, username: r.username, folder: r.folder, auth: r.auth, hasSecret: Boolean(r.secret_cipher), secretHint: r.secret_hint,
  hostKey: r.host_key, testedAt: when(r.tested_at), on: r.on, switchedAt: when(r.switched_at), switchedBy: r.switched_by_label,
  schedule: readSchedule(json(r.schedule)), nextLookAt: when(r.next_look_at), lastLookAt: when(r.last_look_at), lastLookOk: r.last_look_ok,
  lastLookMessage: r.last_look_message, failingSince: when(r.failing_since), dueChecked: when(r.due_checked), missing: r.missing ?? [],
  createdAt: new Date(r.created_at), createdBy: r.created_by_label, removedAt: when(r.removed_at),
});

const isId = (id: string): boolean => /^[0-9a-f-]{36}$/i.test(id);

/** Whether it can be switched on: the drop account exists on the files box, or a look at the operator's server has worked. */
export const isReady = (c: Connector): boolean => (c.kind === "drop" ? c.provisionedAt !== null : c.testedAt !== null);
/** Something a person should look at: looks are failing, or files that were due have not come. */
export const inTrouble = (c: Connector): boolean => c.on && (c.failingSince !== null || c.missing.length > 0);

export function stateWords(c: Connector): string {
  if (c.removedAt) return "Removed";
  if (!isReady(c)) return c.kind === "drop" ? "Being set up by Londa" : c.hasSecret ? "Not tested yet" : "Waiting for your server's details";
  if (!c.on) return "Ready. Switched off";
  if (c.failingSince) return "On. Londa cannot read it";
  if (c.missing.length > 0) return "On. Files that were due have not come";
  return "On";
}

export async function listConnectors(orgId: string): Promise<Connector[]> {
  const rows = await sql<Row[]>`select * from connectors where org_id = ${orgId} and removed_at is null order by created_at, id`;
  return rows.map(toConnector);
}

export async function getConnector(orgId: string, id: string): Promise<Connector | null> {
  if (!isId(id)) return null;
  const [row] = await sql<Row[]>`select * from connectors where org_id = ${orgId} and id = ${id} and removed_at is null`;
  return row ? toConnector(row) : null;
}

/** A drop account's name says nothing about whose it is: the files box never learns an operator's name. */
const newAccount = (): string => `d-${randomBytes(8).toString("hex").slice(0, 12)}`;

/** Made by the platform owner (the database refuses anyone else). A drop connector gets its account name here. */
export async function createConnector(o: { orgId: string; kind: ConnectorKind; name: string; by: string; now: Date }): Promise<Connector> {
  const [row] = await sql<Row[]>`
    insert into connectors (org_id, kind, name, drop_account, folder, port, created_at, created_by_label)
    values (${o.orgId}, ${o.kind}, ${o.name}, ${o.kind === "drop" ? newAccount() : null}, ${o.kind === "pull" ? "/" : null}, ${o.kind === "pull" ? 22 : null},
            ${o.now.toISOString()}::timestamptz, ${o.by})
    returning *`;
  return toConnector(row!);
}

export async function markRemoved(orgId: string, id: string, by: string, now: Date): Promise<void> {
  await sql`update connectors set removed_at = ${now.toISOString()}::timestamptz, removed_by_label = ${by}, "on" = false, secret_cipher = null, secret_hint = null where org_id = ${orgId} and id = ${id}`;
}

export async function setDropKey(orgId: string, id: string, publicKey: string, now: Date): Promise<void> {
  await sql`update connectors set public_key = ${publicKey}, provisioned_at = ${now.toISOString()}::timestamptz where org_id = ${orgId} and id = ${id}`;
}

export interface PullDetails {
  host: string;
  port: number;
  username: string;
  folder: string;
  auth: "password" | "key";
  /** A new secret, sealed. Null keeps the one saved. */
  secretCipher: string | null;
  secretHint: string | null;
  /** The server's key the admin confirmed. */
  hostKey: string;
}

/** New details have not been tested, so the connector goes off until a look has worked. */
export async function savePullDetails(orgId: string, id: string, d: PullDetails): Promise<void> {
  await sql`
    update connectors set host = ${d.host}, port = ${d.port}, username = ${d.username}, folder = ${d.folder}, auth = ${d.auth},
      secret_cipher = coalesce(${d.secretCipher}, secret_cipher), secret_hint = coalesce(${d.secretHint}, secret_hint), host_key = ${d.hostKey},
      tested_at = null, "on" = false, failing_since = null, last_look_at = null, last_look_ok = null, last_look_message = null
    where org_id = ${orgId} and id = ${id}`;
}

export async function setTested(orgId: string, id: string, now: Date | null): Promise<void> {
  await sql`update connectors set tested_at = ${now ? now.toISOString() : null}::timestamptz where org_id = ${orgId} and id = ${id}`;
}

export async function setSwitch(orgId: string, id: string, on: boolean, by: string, now: Date, nextLookAt: Date | null): Promise<void> {
  await sql`
    update connectors set "on" = ${on}, switched_at = ${now.toISOString()}::timestamptz, switched_by_label = ${by}, next_look_at = ${nextLookAt ? nextLookAt.toISOString() : null}::timestamptz,
      failing_since = null, missing = '{}'::text[],
      -- Due times before the switch are not judged: nothing was expected while it was off.
      due_checked = ${on ? now.toISOString() : null}::timestamptz
    where org_id = ${orgId} and id = ${id}`;
}

export async function setSchedule(orgId: string, id: string, schedule: Schedule, nextLookAt: Date | null, now: Date): Promise<void> {
  await sql`
    update connectors set schedule = ${JSON.stringify(schedule)}::jsonb, next_look_at = case when "on" then ${nextLookAt ? nextLookAt.toISOString() : null}::timestamptz else next_look_at end,
      due_checked = ${now.toISOString()}::timestamptz, missing = '{}'::text[]
    where org_id = ${orgId} and id = ${id}`;
}

/**
 * Takes the turn to look, if it is still there to take: two workers that both see a look is due
 * do not both make it. Returns whether this caller has it.
 */
export async function claimLook(orgId: string, id: string, now: Date, nextLookAt: Date): Promise<boolean> {
  const rows = await sql`
    update connectors set next_look_at = ${nextLookAt.toISOString()}::timestamptz
    where org_id = ${orgId} and id = ${id} and "on" and removed_at is null and (next_look_at is null or next_look_at <= ${now.toISOString()}::timestamptz)
    returning id`;
  return rows.length > 0;
}

/** How a look ended. Returns what it was like before, so a change (began failing, works again) is told once. */
export async function recordLook(orgId: string, id: string, o: { ok: boolean; message: string; now: Date; nextLookAt: Date | null }): Promise<{ wasFailing: boolean }> {
  const [before] = await sql<Array<{ failing_since: Date | null }>>`select failing_since from connectors where org_id = ${orgId} and id = ${id}`;
  await sql`
    update connectors set last_look_at = ${o.now.toISOString()}::timestamptz, last_look_ok = ${o.ok}, last_look_message = ${o.message},
      failing_since = case when ${o.ok} then null else coalesce(failing_since, ${o.now.toISOString()}::timestamptz) end,
      next_look_at = case when "on" then ${o.nextLookAt ? o.nextLookAt.toISOString() : null}::timestamptz else next_look_at end
    where org_id = ${orgId} and id = ${id}`;
  return { wasFailing: Boolean(before?.failing_since) };
}

export async function recordDue(orgId: string, id: string, dueChecked: Date, missing: string[]): Promise<void> {
  await sql`update connectors set due_checked = ${dueChecked.toISOString()}::timestamptz, missing = ${missing} where org_id = ${orgId} and id = ${id}`;
}

/** The saved password or private key, opened at the moment of a look and never sent to a screen. */
export async function openConnectorSecret(orgId: string, id: string): Promise<string | null> {
  const [row] = await sql<Array<{ secret_cipher: string | null }>>`select secret_cipher from connectors where org_id = ${orgId} and id = ${id}`;
  if (!row?.secret_cipher) return null;
  try {
    return openSecret(row.secret_cipher);
  } catch {
    return null;
  }
}

export type FileStatus = "fetching" | "ready" | "held" | "written" | "imported" | "refused" | "duplicate" | "failed";

export interface ConnectorFile {
  id: string;
  connectorId: string;
  name: string;
  size: number;
  modifiedAt: Date;
  fileHash: string | null;
  importId: string | null;
  status: FileStatus;
  note: string | null;
  at: Date;
  /** The import it became, as it stands now: a person may have finished or discarded a held file since. */
  importStatus: string | null;
  importKind: string | null;
  rowsAdded: number | null;
  rowsUpdated: number | null;
  rowsSetAside: number | null;
}

interface FileRow {
  id: string; connector_id: string; name: string; size: string | number; modified_at: Date; file_hash: string | null; import_id: string | null; status: FileStatus;
  note: string | null; at: Date; import_status: string | null; import_kind: string | null; rows_added: number | null; rows_updated: number | null; rows_set_aside: number | null;
}

const toFile = (r: FileRow): ConnectorFile => ({
  id: r.id, connectorId: r.connector_id, name: r.name, size: Number(r.size), modifiedAt: new Date(r.modified_at), fileHash: r.file_hash, importId: r.import_id,
  status: r.status, note: r.note, at: new Date(r.at), importStatus: r.import_status, importKind: r.import_kind, rowsAdded: r.rows_added, rowsUpdated: r.rows_updated,
  rowsSetAside: r.rows_set_aside,
});

export async function listFiles(orgId: string, connectorId: string, limit = 50): Promise<ConnectorFile[]> {
  const rows = await sql<FileRow[]>`
    select f.*, i.status as import_status, i.kind as import_kind, i.rows_added, i.rows_updated, i.rows_set_aside from connector_files f left join imports i on i.id = f.import_id and i.org_id = f.org_id
    where f.org_id = ${orgId} and f.connector_id = ${connectorId} order by f.at desc, f.name, f.id limit ${limit}`;
  return rows.map(toFile);
}

/** The files of one connector still on their way through: read, and not yet finished with. */
export async function openFiles(orgId: string, connectorId: string): Promise<ConnectorFile[]> {
  const rows = await sql<FileRow[]>`
    select f.*, i.status as import_status, i.kind as import_kind, i.rows_added, i.rows_updated, i.rows_set_aside from connector_files f left join imports i on i.id = f.import_id and i.org_id = f.org_id
    where f.org_id = ${orgId} and f.connector_id = ${connectorId} and f.status in ('ready', 'written') order by f.at, f.id`;
  return rows.map(toFile);
}

/** Whether this very file (same name, size and time on the server) has been read before. A pull leaves files where they are, so this is how one is not read twice. */
export async function seenBefore(orgId: string, connectorId: string, f: { name: string; size: number; modifiedAt: Date }): Promise<boolean> {
  const [row] = await sql<Array<{ n: number }>>`
    select count(*)::int as n from connector_files
    where org_id = ${orgId} and connector_id = ${connectorId} and name = ${f.name} and size = ${f.size} and modified_at = ${f.modifiedAt.toISOString()}::timestamptz and status not in ('fetching', 'failed')`;
  return (row?.n ?? 0) > 0;
}

export async function startFile(o: { orgId: string; connectorId: string; name: string; size: number; modifiedAt: Date; now: Date }): Promise<string> {
  // A read that was interrupted left its line behind: it is taken up again, not written twice.
  const [again] = await sql<Array<{ id: string }>>`
    select id from connector_files where org_id = ${o.orgId} and connector_id = ${o.connectorId} and name = ${o.name} and status in ('fetching', 'failed') order by at desc limit 1`;
  if (again) {
    await sql`update connector_files set status = 'fetching', note = null, size = ${o.size}, modified_at = ${o.modifiedAt.toISOString()}::timestamptz, at = ${o.now.toISOString()}::timestamptz where org_id = ${o.orgId} and id = ${again.id}`;
    return again.id;
  }
  const [row] = await sql<Array<{ id: string }>>`
    insert into connector_files (org_id, connector_id, name, size, modified_at, status, at)
    values (${o.orgId}, ${o.connectorId}, ${o.name}, ${o.size}, ${o.modifiedAt.toISOString()}::timestamptz, 'fetching', ${o.now.toISOString()}::timestamptz)
    returning id`;
  return row!.id;
}

export async function setFile(orgId: string, id: string, o: { status: FileStatus; note?: string | null; importId?: string | null; fileHash?: string | null }): Promise<void> {
  await sql`
    update connector_files set status = ${o.status}, note = ${o.note ?? null}, import_id = coalesce(${o.importId ?? null}::uuid, import_id), file_hash = coalesce(${o.fileHash ?? null}, file_hash)
    where org_id = ${orgId} and id = ${id}`;
}

/** Which of these kinds of file have been committed since a moment, by a connector or by hand. */
export async function kindsArrivedSince(orgId: string, since: Date, kinds: readonly string[]): Promise<string[]> {
  if (kinds.length === 0) return [];
  const rows = await sql<Array<{ kind: string }>>`
    select distinct kind from imports where org_id = ${orgId} and status = 'committed' and committed_at > ${since.toISOString()}::timestamptz and kind = any(${kinds as string[]})`;
  return rows.map((r) => r.kind);
}

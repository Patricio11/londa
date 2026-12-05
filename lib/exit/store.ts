// The record of an operator's exit (Phase 12). Read and written by the platform owner only: the
// database checks (the "platform" reach in migration 0018).

import { sql } from "@/db/client";
import { getClock } from "@/lib/clock";

export type ExitStatus = "exporting" | "deleting" | "done" | "failed";

export interface ExportFile {
  name: string;
  rows: number | null;
  sha256: string;
}

export interface Kept {
  what: string;
  count: number;
  why: string;
}

export interface Exit {
  id: string;
  orgId: string;
  status: ExitStatus;
  reason: string;
  askedBy: { id: string; displayName: string };
  askedAt: Date;
  exportFile: string | null;
  exportBytes: number | null;
  exportHash: string | null;
  exportFiles: ExportFile[] | null;
  exportRemovedAt: Date | null;
  exportRemovedBy: string | null;
  removed: Record<string, number>;
  kept: Kept[] | null;
  certificateHtml: string | null;
  certificateHash: string | null;
  finishedAt: Date | null;
}

interface Row {
  id: string; org_id: string; status: ExitStatus; reason: string; asked_by_member_id: string; asked_by_label: string; asked_at: Date; export_file: string | null;
  export_bytes: string | number | null; export_hash: string | null; export_files: unknown; export_removed_at: Date | null; export_removed_by: string | null;
  removed: unknown; kept: unknown; certificate_html: string | null; certificate_hash: string | null; finished_at: Date | null;
}
const json = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
const toExit = (r: Row): Exit => ({
  id: r.id, orgId: r.org_id, status: r.status, reason: r.reason, askedBy: { id: r.asked_by_member_id, displayName: r.asked_by_label }, askedAt: new Date(r.asked_at),
  exportFile: r.export_file, exportBytes: r.export_bytes === null ? null : Number(r.export_bytes), exportHash: r.export_hash,
  exportFiles: r.export_files ? json(r.export_files) : null, exportRemovedAt: r.export_removed_at ? new Date(r.export_removed_at) : null, exportRemovedBy: r.export_removed_by,
  removed: json(r.removed ?? {}), kept: r.kept ? json(r.kept) : null, certificateHtml: r.certificate_html, certificateHash: r.certificate_hash,
  finishedAt: r.finished_at ? new Date(r.finished_at) : null,
});

const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export async function createExit(orgId: string, by: { id: string; displayName: string }, reason: string): Promise<string> {
  const [row] = await sql<Array<{ id: string }>>`
    insert into exits (org_id, status, reason, asked_by_member_id, asked_by_label, asked_at)
    values (${orgId}, 'exporting', ${reason}, ${by.id}, ${by.displayName}, ${getClock().now().toISOString()}::timestamptz) returning id`;
  return row!.id;
}

export async function getExit(id: string): Promise<Exit | null> {
  if (!isId(id)) return null;
  const [row] = await sql<Row[]>`select * from exits where id = ${id}`;
  return row ? toExit(row) : null;
}

/** The operator's exit, if one was ever started: the newest. */
export async function exitOf(orgId: string): Promise<Exit | null> {
  if (!isId(orgId)) return null;
  const [row] = await sql<Row[]>`select * from exits where org_id = ${orgId} order by asked_at desc limit 1`;
  return row ? toExit(row) : null;
}

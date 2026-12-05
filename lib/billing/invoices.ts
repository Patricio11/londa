// Invoices from Londa to an operator, paid by EFT (ROADMAP.md Phase 15). A draft is the owner's
// to change. Issued, it has a number from one sequence and carries both sides' details as they
// were that day; the database then lets only "paid" and "void" be written on it (migration 0023).

import { sql } from "@/db/client";
import type { Line, Sums } from "@/lib/billing/words";

export type InvoiceStatus = "draft" | "issued" | "paid" | "void";

export interface Invoice extends Sums {
  id: string;
  orgId: string;
  number: string | null;
  status: InvoiceStatus;
  period: string | null;
  lines: Line[];
  seller: Record<string, string> | null;
  buyer: Record<string, string> | null;
  createdAt: Date;
  createdBy: string;
  issuedAt: Date | null;
  issuedBy: string | null;
  /** "2026-12-15" */
  dueDay: string | null;
  paidDay: string | null;
  paidNote: string | null;
  paidBy: string | null;
  voidAt: Date | null;
  voidReason: string | null;
}

interface Row {
  id: string; org_id: string; number: string | null; status: InvoiceStatus; period: string | null; lines: Line[]; subtotal_cents: string | number; vat_bp: number;
  vat_cents: string | number; total_cents: string | number; seller: Record<string, string> | null; buyer: Record<string, string> | null; created_at: string; created_by_label: string;
  issued_at: string | null; issued_by_label: string | null; due_day: string | null; paid_day: string | null; paid_note: string | null; paid_by_label: string | null;
  void_at: string | null; void_reason: string | null;
}

const toInvoice = (r: Row): Invoice => ({
  id: r.id, orgId: r.org_id, number: r.number, status: r.status, period: r.period, lines: r.lines, subtotalCents: Number(r.subtotal_cents), vatBp: r.vat_bp,
  vatCents: Number(r.vat_cents), totalCents: Number(r.total_cents), seller: r.seller, buyer: r.buyer, createdAt: new Date(r.created_at), createdBy: r.created_by_label,
  issuedAt: r.issued_at ? new Date(r.issued_at) : null, issuedBy: r.issued_by_label, dueDay: r.due_day, paidDay: r.paid_day, paidNote: r.paid_note, paidBy: r.paid_by_label,
  voidAt: r.void_at ? new Date(r.void_at) : null, voidReason: r.void_reason,
});

const COLUMNS = sql`id, org_id, number, status, period, lines, subtotal_cents, vat_bp, vat_cents, total_cents, seller, buyer, created_at, created_by_label,
  issued_at, issued_by_label, due_day::text as due_day, paid_day::text as paid_day, paid_note, paid_by_label, void_at, void_reason`;

export async function getInvoice(id: string): Promise<Invoice | null> {
  const [row] = await sql<Row[]>`select ${COLUMNS} from invoices where id = ${id}`;
  return row ? toInvoice(row) : null;
}

/** One operator's invoices, newest first. An operator is never given a draft: the database leaves them out. */
export async function invoicesOf(orgId: string): Promise<Invoice[]> {
  return (await sql<Row[]>`select ${COLUMNS} from invoices where org_id = ${orgId} order by created_at desc, id`).map(toInvoice);
}

/** Every operator's invoices, newest first. For the platform owner. */
export async function allInvoices(limit = 200): Promise<Invoice[]> {
  return (await sql<Row[]>`select ${COLUMNS} from invoices order by created_at desc, id limit ${limit}`).map(toInvoice);
}

export async function draftInvoice(orgId: string, o: { period: string | null; lines: Line[]; sums: Sums; by: string; now: Date }): Promise<string> {
  const [made] = await sql<Array<{ id: string }>>`
    insert into invoices (org_id, period, lines, subtotal_cents, vat_bp, vat_cents, total_cents, created_at, created_by_label)
    values (${orgId}, ${o.period}, ${JSON.stringify(o.lines)}::jsonb, ${o.sums.subtotalCents}, ${o.sums.vatBp}, ${o.sums.vatCents}, ${o.sums.totalCents}, ${o.now.toISOString()}::timestamptz, ${o.by})
    returning id`;
  return made!.id;
}

export async function changeDraft(id: string, o: { lines: Line[]; sums: Sums }): Promise<boolean> {
  const done = await sql`
    update invoices set lines = ${JSON.stringify(o.lines)}::jsonb, subtotal_cents = ${o.sums.subtotalCents}, vat_bp = ${o.sums.vatBp}, vat_cents = ${o.sums.vatCents}, total_cents = ${o.sums.totalCents}
    where id = ${id} and status = 'draft' returning id`;
  return done.length > 0;
}

export async function removeDraft(id: string): Promise<boolean> {
  return (await sql`delete from invoices where id = ${id} and status = 'draft' returning id`).length > 0;
}

/** Issues a draft: it takes the next number, and both sides' details are written onto it. Null: it was not a draft. */
export async function issueInvoice(id: string, o: { seller: Record<string, string>; buyer: Record<string, string>; dueDay: string; by: string; now: Date }): Promise<string | null> {
  const [done] = await sql<Array<{ number: string }>>`
    update invoices set status = 'issued', number = 'INV-' || lpad(nextval('invoice_numbers')::text, 6, '0'), seller = ${JSON.stringify(o.seller)}::jsonb, buyer = ${JSON.stringify(o.buyer)}::jsonb,
      issued_at = ${o.now.toISOString()}::timestamptz, issued_by_label = ${o.by}, due_day = ${o.dueDay}::date
    where id = ${id} and status = 'draft' returning number`;
  return done?.number ?? null;
}

export async function markPaid(id: string, o: { paidDay: string; note: string; by: string }): Promise<boolean> {
  return (await sql`update invoices set status = 'paid', paid_day = ${o.paidDay}::date, paid_note = ${o.note}, paid_by_label = ${o.by} where id = ${id} and status = 'issued' returning id`).length > 0;
}

/** A payment recorded by mistake is taken back. The audit log keeps both. */
export async function markUnpaid(id: string): Promise<boolean> {
  return (await sql`update invoices set status = 'issued', paid_day = null, paid_note = null, paid_by_label = null where id = ${id} and status = 'paid' returning id`).length > 0;
}

export async function voidInvoice(id: string, o: { reason: string; now: Date }): Promise<boolean> {
  return (await sql`update invoices set status = 'void', void_at = ${o.now.toISOString()}::timestamptz, void_reason = ${o.reason} where id = ${id} and status = 'issued' returning id`).length > 0;
}

/** Issued and not paid, with its last day to pay behind it. */
export const isOverdue = (i: Pick<Invoice, "status" | "dueDay">, today: string): boolean => i.status === "issued" && i.dueDay !== null && i.dueDay < today;

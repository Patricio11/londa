// Operators and their staff, as the platform owner and an operator admin see them. Staff, never
// players: nothing here reads a player record.

import { and, asc, count, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { invitations, orgMembers, orgs, users } from "@/db/schema";
import { getClock } from "@/lib/clock";
import { isRole, type Role } from "@/lib/guard/roles";
import { isId } from "@/lib/ids";

/** South Africa's nine provinces. Each licenses bookmakers through its own board. */
export const PROVINCES = ["Eastern Cape", "Free State", "Gauteng", "KwaZulu-Natal", "Limpopo", "Mpumalanga", "North West", "Northern Cape", "Western Cape"] as const;

export const STATUS_WORDS: Record<string, string> = { pending: "Waiting for the licence check", active: "Active", suspended: "Suspended", closed: "Left. Its data is deleted" };

export type OperatorRow = typeof orgs.$inferSelect & { staff: number };

export async function listOperators(): Promise<OperatorRow[]> {
  const staff = db
    .select({ orgId: orgMembers.orgId, n: count().as("n") })
    .from(orgMembers)
    .where(and(isNull(orgMembers.removedAt), isNull(orgMembers.supportFor)))
    .groupBy(orgMembers.orgId)
    .as("staff");
  const rows = await db
    .select({ org: orgs, staff: sql<number>`coalesce(${staff.n}, 0)::int` })
    .from(orgs)
    .leftJoin(staff, eq(staff.orgId, orgs.id))
    .where(eq(orgs.kind, "operator"))
    .orderBy(asc(orgs.name));
  return rows.map((r) => ({ ...r.org, staff: r.staff }));
}

export async function getOperator(id: string): Promise<typeof orgs.$inferSelect | null> {
  if (!isId(id)) return null;
  const [row] = await db.select().from(orgs).where(and(eq(orgs.id, id), eq(orgs.kind, "operator"))).limit(1);
  return row ?? null;
}

export async function getOrg(id: string): Promise<typeof orgs.$inferSelect | null> {
  if (!isId(id)) return null;
  const [row] = await db.select().from(orgs).where(eq(orgs.id, id)).limit(1);
  return row ?? null;
}

export interface StaffRow {
  id: string;
  displayName: string;
  roles: Role[];
  email: string | null;
  twoFactor: boolean;
  userId: string | null;
  createdAt: Date;
}

/** An operator's active staff, with the address they sign in with and whether the app is set up. */
export async function staffOf(orgId: string): Promise<StaffRow[]> {
  const rows = await db
    .select({ m: orgMembers, email: users.email, twoFactor: users.twoFactorEnabled })
    .from(orgMembers)
    .leftJoin(users, eq(users.id, orgMembers.userId))
    .where(and(eq(orgMembers.orgId, orgId), isNull(orgMembers.removedAt), isNull(orgMembers.supportFor)))
    .orderBy(asc(orgMembers.displayName));
  return rows.map((r) => ({
    id: r.m.id,
    displayName: r.m.displayName,
    roles: r.m.roles.filter(isRole),
    email: r.email,
    twoFactor: Boolean(r.twoFactor),
    userId: r.m.userId,
    createdAt: r.m.createdAt,
  }));
}

export interface OpenInvitation {
  id: string;
  email: string;
  roles: Role[];
  invitedBy: string;
  createdAt: Date;
  expiresAt: Date;
}

/** Invitations sent and not yet accepted, withdrawn or expired. */
export async function openInvitations(orgId: string): Promise<OpenInvitation[]> {
  const rows = await db
    .select()
    .from(invitations)
    .where(and(eq(invitations.orgId, orgId), isNull(invitations.acceptedAt), isNull(invitations.revokedAt), gt(invitations.expiresAt, getClock().now())))
    .orderBy(desc(invitations.createdAt));
  return rows.map((r) => ({ id: r.id, email: r.email, roles: r.roles.filter(isRole), invitedBy: r.invitedByLabel, createdAt: r.createdAt, expiresAt: r.expiresAt }));
}

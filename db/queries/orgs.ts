import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { orgMembers, orgs } from "@/db/schema";
import { isRole, type Role } from "@/lib/guard/roles";

export interface Org {
  id: string;
  name: string;
  isSample: boolean;
  /** "operator", or "platform" for Londa's own side. */
  kind: string;
}

export interface Member {
  id: string;
  orgId: string;
  displayName: string;
  initials: string;
  roles: Role[];
  /** Null for a sample member with no sign-in. */
  userId: string | null;
}

/** The sample operator the demo switcher works on. Only ever a generated operator. */
export async function getDemoOrg(): Promise<Org | null> {
  const [row] = await db
    .select({ id: orgs.id, name: orgs.name, isSample: orgs.isSample, kind: orgs.kind })
    .from(orgs)
    .where(eq(orgs.isSample, true))
    .orderBy(asc(orgs.createdAt))
    .limit(1);
  return row ?? null;
}

/** The operator's staff who have not been removed. */
export async function listMembers(orgId: string): Promise<Member[]> {
  const rows = await db
    .select()
    .from(orgMembers)
    .where(and(eq(orgMembers.orgId, orgId), isNull(orgMembers.removedAt), isNull(orgMembers.supportFor)))
    .orderBy(asc(orgMembers.displayName));
  return rows.map((r) => ({
    id: r.id,
    orgId: r.orgId,
    displayName: r.displayName,
    initials: r.initials,
    roles: r.roles.filter(isRole),
    userId: r.userId,
  }));
}

export interface Membership {
  memberId: string;
  org: Org & { status: string };
  roles: Role[];
}

/** Every operator a person is active staff at: operators by name, then Londa's own side. */
export async function membershipsOf(userId: string): Promise<Membership[]> {
  const rows = await db
    .select({ memberId: orgMembers.id, roles: orgMembers.roles, id: orgs.id, name: orgs.name, isSample: orgs.isSample, kind: orgs.kind, status: orgs.status })
    .from(orgMembers)
    .innerJoin(orgs, eq(orgs.id, orgMembers.orgId))
    .where(and(eq(orgMembers.userId, userId), isNull(orgMembers.removedAt)))
    .orderBy(asc(orgs.kind), asc(orgs.name));
  return rows.map((r) => ({
    memberId: r.memberId,
    roles: r.roles.filter(isRole),
    org: { id: r.id, name: r.name, isSample: r.isSample, kind: r.kind, status: r.status },
  }));
}

/** Whether the operator has switched plain-language filters on. It still needs a key in the environment to work. */
export async function getAiFiltersOn(orgId: string): Promise<boolean> {
  const [row] = await db.select({ on: orgs.aiFiltersOn }).from(orgs).where(eq(orgs.id, orgId)).limit(1);
  return row?.on ?? false;
}

export async function setAiFiltersOn(orgId: string, on: boolean): Promise<void> {
  await db.update(orgs).set({ aiFiltersOn: on }).where(eq(orgs.id, orgId));
}

/** The operator a platform owner is working in on support access. Not one that has left. */
export async function getOrgForSupport(orgId: string): Promise<Org | null> {
  const [row] = await db
    .select({ id: orgs.id, name: orgs.name, isSample: orgs.isSample, kind: orgs.kind, status: orgs.status })
    .from(orgs)
    .where(and(eq(orgs.id, orgId), eq(orgs.kind, "operator")))
    .limit(1);
  return row && row.status !== "closed" ? { id: row.id, name: row.name, isSample: row.isSample, kind: row.kind } : null;
}

/** The operator's "Londa support" member a platform owner works as. Never listed as staff. */
export async function getSupportMember(memberId: string, orgId: string): Promise<Member | null> {
  const [r] = await db.select().from(orgMembers).where(and(eq(orgMembers.id, memberId), eq(orgMembers.orgId, orgId))).limit(1);
  if (!r || !r.supportFor) return null;
  return { id: r.id, orgId: r.orgId, displayName: r.displayName, initials: r.initials, roles: r.roles.filter(isRole), userId: r.userId };
}

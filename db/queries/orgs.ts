import { asc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { orgMembers, orgs } from "@/db/schema";
import { isRole, type Role } from "@/lib/guard/roles";

export interface Org {
  id: string;
  name: string;
  isSample: boolean;
}

export interface Member {
  id: string;
  orgId: string;
  displayName: string;
  initials: string;
  roles: Role[];
}

/** Part A has one demo operator and no sign-in. Part B replaces this with the signed-in org. */
export async function getDemoOrg(): Promise<Org | null> {
  const [row] = await db
    .select({ id: orgs.id, name: orgs.name, isSample: orgs.isSample })
    .from(orgs)
    .where(eq(orgs.isSample, true))
    .orderBy(asc(orgs.createdAt))
    .limit(1);
  return row ?? null;
}

export async function listMembers(orgId: string): Promise<Member[]> {
  const rows = await db
    .select()
    .from(orgMembers)
    .where(eq(orgMembers.orgId, orgId))
    .orderBy(asc(orgMembers.displayName));
  return rows.map((r) => ({
    id: r.id,
    orgId: r.orgId,
    displayName: r.displayName,
    initials: r.initials,
    roles: r.roles.filter(isRole),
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

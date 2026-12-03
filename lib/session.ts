// Part A: there is no sign-in. A clearly labelled demo switcher picks which member of staff you
// are, and a cookie remembers it. Part B replaces this file with real accounts.

import { cookies } from "next/headers";
import { cache } from "react";
import { getDemoOrg, listMembers, type Member, type Org } from "@/db/queries/orgs";

export const DEMO_MEMBER_COOKIE = "londa_demo_member";
export const RAIL_COOKIE = "londa_rail";

export interface Session {
  org: Org;
  member: Member;
  members: Member[];
}

export const getSession = cache(async (): Promise<Session | null> => {
  const org = await getDemoOrg();
  if (!org) return null;
  const members = await listMembers(org.id);
  const jar = await cookies();
  const chosen = jar.get(DEMO_MEMBER_COOKIE)?.value;
  const member =
    members.find((m) => m.id === chosen) ??
    members.find((m) => m.roles.includes("operator_admin")) ??
    members[0];
  if (!member) return null;
  return { org, member, members };
});

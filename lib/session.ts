// Who is asking, and at which operator. Every screen, action and file route asks here.
//
// A real sign-in comes first (Better Auth, lib/auth/server.ts). A person may be staff at more
// than one operator: the one they chose is kept in a cookie and checked against their
// memberships on every request, so a forged cookie reaches nothing.
//
// With no sign-in, and only where the environment runs on generated data (SAMPLE_DATA=1), the
// demo switcher stands in: a member of the sample operator, chosen in the account menu. It never
// reaches a real operator.

import { cookies, headers } from "next/headers";
import { cache } from "react";
import { atGate, setRequestContext } from "@/db/context";
import { getDemoOrg, listMembers, membershipsOf, type Member, type Membership, type Org } from "@/db/queries/orgs";
import { auth } from "@/lib/auth/server";
import { isSampleData } from "@/lib/env";
import { sql } from "@/db/client";
import { getClock } from "@/lib/clock";
import { needsTwoFactor, READ_ONLY } from "@/lib/guard/roles";
import { getOrgForSupport, getSupportMember } from "@/db/queries/orgs";
import { openSupport, SUPPORT_COOKIE, type Support } from "@/lib/support/support";

export const DEMO_MEMBER_COOKIE = "londa_demo_member";
export const ORG_COOKIE = "londa_org";
export const RAIL_COOKIE = "londa_rail";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  twoFactorEnabled: boolean;
}

export interface Session {
  org: Org;
  member: Member;
  /** The operator's active staff. */
  members: Member[];
  /** True when the demo switcher stands in for a sign-in. */
  demo: boolean;
  /** The signed-in person. Null in the demo. */
  user: SessionUser | null;
  /** Every operator the person may move to. Empty in the demo. */
  memberships: Membership[];
  /**
   * Set while a platform owner is working inside this operator on support access. The member is
   * then the operator's "Londa support" member, and `home` is their own side to go back to.
   */
  support?: Support & { platformOrgId: string; by: string };
  /**
   * Set while the operator is read-only: a pilot that ended, or the platform owner's decision.
   * The member's roles then carry READ_ONLY, so every check of what may be done answers no for
   * anything that brings in, sends out, records or changes.
   */
  readOnly?: { since: Date | null; reason: string };
  /** The pilot's last moment, while the operator is on one. */
  pilotEndsAt?: Date;
}

/**
 * Where the operator stands with Londa, read at the gate. A pilot whose last moment has passed is
 * read-only from that moment, without waiting for the clockwork to write it down.
 */
async function standingAtGate(orgId: string): Promise<Pick<Session, "readOnly" | "pilotEndsAt">> {
  const [row] = await sql<Array<{ stage: string; pilot_ends_at: string | null; read_only_at: string | null; read_only_reason: string | null }>>`
    select stage, pilot_ends_at, read_only_at, read_only_reason from billing where org_id = ${orgId}`;
  if (!row) return {};
  const ends = row.pilot_ends_at ? new Date(row.pilot_ends_at) : null;
  if (row.stage === "read_only") return { readOnly: { since: row.read_only_at ? new Date(row.read_only_at) : null, reason: row.read_only_reason ?? "" } };
  if (row.stage === "pilot" && ends) return ends <= getClock().now() ? { readOnly: { since: ends, reason: "The pilot has ended. To carry on, speak to Londa." } } : { pilotEndsAt: ends };
  return {};
}

/** A read-only operator's member: the same person, with what they may do held back. */
const held = (member: Member, standing: Pick<Session, "readOnly">): Member => (standing.readOnly ? { ...member, roles: [...member.roles, READ_ONLY] } : member);

export type Gate =
  | { kind: "ok"; session: Session }
  | { kind: "signed_out" }
  /** Signed in, but their role asks for the authenticator app and it is not set up yet. */
  | { kind: "needs_two_factor"; user: SessionUser }
  | { kind: "no_operator"; user: SessionUser }
  | { kind: "pending"; user: SessionUser; org: Org }
  | { kind: "suspended"; user: SessionUser; org: Org };

/** The signed-in person, or null. Never throws: a broken cookie is no sign-in. */
export const getSignedInUser = cache(async (): Promise<SessionUser | null> => {
  try {
    const found = await auth.api.getSession({ headers: await headers() });
    if (!found) return null;
    const u = found.user;
    return { id: u.id, email: u.email, name: u.name, twoFactorEnabled: Boolean(u.twoFactorEnabled) };
  } catch {
    return null;
  }
});

/**
 * Who is asking. Working it out reads the registry of operators and staff at the gate (read only).
 * Once it is known, the request is given its operator, and from then on the database lets every
 * query the request makes see that operator's rows and no other's (db/context.ts).
 */
export const getGate = cache(async (): Promise<Gate> => {
  const gate = await atGate(resolveGate);
  if (gate.kind === "ok") {
    const { org, member } = gate.session;
    const platform = org.kind === "platform" && member.roles.includes("platform_admin") ? member.id : undefined;
    setRequestContext({ orgId: org.id, platform });
  }
  return gate;
});

async function resolveGate(): Promise<Gate> {
  const user = await getSignedInUser();
  const jar = await cookies();
  if (user) {
    const memberships = await membershipsOf(user.id);
    if (memberships.length === 0) return { kind: "no_operator", user };
    if (!user.twoFactorEnabled && memberships.some((m) => needsTwoFactor(m.roles))) return { kind: "needs_two_factor", user };
    // Support access: a platform owner, inside one operator, for a short time. The cookie only
    // names it. The record must be theirs, not ended and not run out, and they must still be a
    // platform owner.
    const own = memberships.find((m) => m.org.kind === "platform" && m.roles.includes("platform_admin"));
    if (own) {
      const support = await openSupport(jar.get(SUPPORT_COOKIE)?.value, user.id);
      if (support && support.platformMemberId === own.memberId) {
        const [org, member] = await Promise.all([getOrgForSupport(support.orgId), getSupportMember(support.memberId, support.orgId)]);
        if (org && member) {
          const members = await listMembers(org.id);
          const standing = await standingAtGate(org.id);
          return { kind: "ok", session: { org, member: held(member, standing), ...standing, members, demo: false, user, memberships: [], support: { ...support, platformOrgId: own.org.id, by: member.displayName.match(/\((.*)\)$/)?.[1] ?? member.displayName } } };
        }
      }
    }
    const chosen = jar.get(ORG_COOKIE)?.value;
    const here = memberships.find((m) => m.org.id === chosen) ?? memberships[0]!;
    const org: Org = { id: here.org.id, name: here.org.name, isSample: here.org.isSample, kind: here.org.kind };
    // An operator that left is as shut as one that is suspended. (Its staff are unlinked too, so this is belt and braces.)
    if (here.org.status === "suspended" || here.org.status === "closed") return { kind: "suspended", user, org };
    if (here.org.status === "pending") return { kind: "pending", user, org };
    const members = await listMembers(org.id);
    const member = members.find((m) => m.id === here.memberId);
    if (!member) return { kind: "no_operator", user };
    const standing = org.kind === "operator" ? await standingAtGate(org.id) : {};
    return { kind: "ok", session: { org, member: held(member, standing), ...standing, members, demo: false, user, memberships } };
  }

  if (!isSampleData()) return { kind: "signed_out" };
  const org = await getDemoOrg();
  if (!org) return { kind: "signed_out" };
  const members = await listMembers(org.id);
  // Only the generated staff. Someone who signs in for real is never stood in for by the switcher.
  const demoStaff = members.filter((m) => !m.userId);
  const picked = jar.get(DEMO_MEMBER_COOKIE)?.value;
  const member = demoStaff.find((m) => m.id === picked) ?? demoStaff.find((m) => m.roles.includes("operator_admin")) ?? demoStaff[0];
  if (!member) return { kind: "signed_out" };
  return { kind: "ok", session: { org, member, members, demo: true, user: null, memberships: [] } };
}

/** The session for work at an operator, or null: signed out, held at a gate, or nothing set up. */
export const getSession = cache(async (): Promise<Session | null> => {
  const gate = await getGate();
  return gate.kind === "ok" ? gate.session : null;
});

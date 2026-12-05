// Who can do what (ROADMAP.md, Appendix F). The server checks these. The screen only follows.

export const ROLES = [
  "retention_lead",
  "protection_officer",
  "operator_admin",
  "viewer",
  "platform_admin",
] as const;
export type Role = (typeof ROLES)[number];

/** The roles an operator admin can give: every role but the platform owner's. */
export const OPERATOR_ROLES: readonly Role[] = ["retention_lead", "protection_officer", "operator_admin", "viewer"];

export const ROLE_LABEL: Record<Role, string> = {
  retention_lead: "Retention lead",
  protection_officer: "Protection officer",
  operator_admin: "Operator admin",
  viewer: "Viewer",
  platform_admin: "Platform owner",
};

export type Permission =
  | "desk.see"
  | "keep.read"
  | "keep.work"
  | "protect.read"
  | "protect.reasons"
  | "protect.work"
  | "player.open"
  | "player.open_locked_in_full"
  | "lists.build_and_export"
  | "lock.release"
  | "review.place_or_end"
  | "rules.change"
  | "pack.sign"
  | "imports.run"
  | "evidence_and_audit.read"
  | "consent.read"
  | "exclusions.read"
  | "team_and_settings.manage"
  /** Read the operator's requests to the platform owner, and ask or withdraw one. */
  | "requests.read"
  /** Grant or decline what operators ask of the platform. The platform owner only. */
  | "platform.requests"
  /** Add operators, record their licence check, suspend them. The platform owner only. */
  | "platform.operators"
  /** Set up the services Londa calls, with their keys. The platform owner only. */
  | "platform.integrations"
  /** Read the audit log of Londa's own side. The platform owner only. */
  | "platform.audit"
  /** Keep the breach register. The platform owner only. */
  | "platform.breaches";

const GRANTS: Record<Role, readonly Permission[]> = {
  retention_lead: [
    "desk.see",
    "keep.read",
    "keep.work",
    "protect.read",
    "player.open",
    "lists.build_and_export",
    "consent.read",
  ],
  protection_officer: [
    "desk.see",
    "keep.read",
    "protect.read",
    "protect.reasons",
    "protect.work",
    "player.open",
    "player.open_locked_in_full",
    "lock.release",
    "review.place_or_end",
    "rules.change",
    "pack.sign",
    "evidence_and_audit.read",
    "consent.read",
    "exclusions.read",
    "requests.read",
  ],
  operator_admin: [
    "desk.see",
    "keep.read",
    "keep.work",
    "protect.read",
    "protect.reasons",
    "protect.work",
    "player.open",
    "player.open_locked_in_full",
    "lists.build_and_export",
    "rules.change",
    "imports.run",
    "evidence_and_audit.read",
    "consent.read",
    "exclusions.read",
    "team_and_settings.manage",
    "requests.read",
  ],
  viewer: ["desk.see", "protect.reasons", "evidence_and_audit.read"],
  // The platform owner decides what operators ask of the platform, and reads no player data by role.
  platform_admin: ["platform.requests", "platform.operators", "platform.integrations", "platform.audit", "platform.breaches"],
};

/**
 * Someone holding two roles gets the wider view of the two. Platform admin holds no operator
 * permission here: platform access to an operator's data is its own audited path (Part B).
 */
export function can(roles: readonly Role[], permission: Permission): boolean {
  return roles.some((role) => GRANTS[role].includes(permission));
}

/**
 * Permissions that work only on Londa's own side. The demo's platform owner sits in the sample
 * operator: there these give nothing, so the platform owner never reads an operator's records by role.
 */
export const PLATFORM_SIDE_ONLY: readonly Permission[] = ["platform.operators", "platform.integrations", "platform.audit", "platform.breaches"];

/** A permission, checked against where the person is working: an operator, or Londa's own side. */
export function canHere(roles: readonly Role[], permission: Permission, orgKind: string): boolean {
  if (PLATFORM_SIDE_ONLY.includes(permission) && orgKind !== "platform") return false;
  return can(roles, permission);
}

/** Roles that must sign in with an authenticator app as well as a password (ROADMAP.md Phase 10). */
export const TWO_FACTOR_ROLES: readonly Role[] = ["protection_officer", "operator_admin", "platform_admin"];

export function needsTwoFactor(roles: readonly Role[]): boolean {
  return roles.some((r) => TWO_FACTOR_ROLES.includes(r));
}

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

// Who can do what (ROADMAP.md, Appendix F). The server checks these. The screen only follows.

export const ROLES = [
  "retention_lead",
  "protection_officer",
  "operator_admin",
  "viewer",
  "platform_admin",
] as const;
/**
 * Not a role anyone is given. The session adds it to a person's roles while their operator is
 * read-only (a pilot that ended, or the platform owner's decision), and `can` then holds back
 * everything in STOPPED_WHEN_READ_ONLY. It is never stored and never offered on Team.
 */
export const READ_ONLY = "read_only" as const;
export type Role = (typeof ROLES)[number] | typeof READ_ONLY;

/** The roles an operator admin can give: every role but the platform owner's. */
export const OPERATOR_ROLES: readonly Role[] = ["retention_lead", "protection_officer", "operator_admin", "viewer"];

export const ROLE_LABEL: Record<Role, string> = {
  retention_lead: "Retention lead",
  protection_officer: "Protection officer",
  operator_admin: "Operator admin",
  viewer: "Viewer",
  platform_admin: "Platform owner",
  read_only: "Read-only",
};

/** What each role does, in a sentence. */
export const ROLE_HINT: Record<Role, string> = {
  retention_lead: "Works the Keep list and builds promo lists. Sees that a player is locked, never why.",
  protection_officer: "Works Protect, reads why, releases locks and signs the evidence pack.",
  operator_admin: "Imports the files, manages the team and the settings.",
  viewer: "Reads the Desk, the evidence and the audit log. Changes nothing.",
  platform_admin: "",
  read_only: "",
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
  /** Read where the operator stands with Londa (pilot, paying, read-only) and its invoices. */
  | "billing.read"
  /** Londa's own details, the plans, each operator's pilot and terms, and invoices. The platform owner only. */
  | "platform.billing"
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
    "billing.read",
  ],
  viewer: ["desk.see", "protect.reasons", "evidence_and_audit.read"],
  // The platform owner decides what operators ask of the platform, and reads no player data by role.
  platform_admin: ["platform.requests", "platform.operators", "platform.integrations", "platform.audit", "platform.breaches", "platform.billing"],
  read_only: [],
};

/**
 * What a read-only operator's staff cannot do, whatever their roles: bring something in, send
 * something out, record work, or change a rule, the team or a setting. Everything else, which is
 * every way of reading, stays as their roles give it. The database holds the same line itself
 * (migration 0023), for when a screen forgets.
 */
export const STOPPED_WHEN_READ_ONLY: readonly Permission[] = [
  "keep.work",
  "protect.work",
  "lists.build_and_export",
  "lock.release",
  "review.place_or_end",
  "rules.change",
  "imports.run",
  "team_and_settings.manage",
];

/**
 * Someone holding two roles gets the wider view of the two. Platform admin holds no operator
 * permission here: platform access to an operator's data is its own audited path (Part B).
 */
export function can(roles: readonly Role[], permission: Permission): boolean {
  if (roles.includes(READ_ONLY) && STOPPED_WHEN_READ_ONLY.includes(permission)) return false;
  return holds(roles, permission);
}

/**
 * Whether the person's roles give a permission, read-only or not. For showing a screen whose
 * controls are then held back (Settings, Team, Rules, Imports, Promo lists): a read-only operator
 * still reads them. Whether something may be done is always `can`.
 */
export function holds(roles: readonly Role[], permission: Permission): boolean {
  return roles.some((role) => GRANTS[role].includes(permission));
}

/**
 * Permissions that work only on Londa's own side. The demo's platform owner sits in the sample
 * operator: there these give nothing, so the platform owner never reads an operator's records by role.
 */
export const PLATFORM_SIDE_ONLY: readonly Permission[] = ["platform.operators", "platform.integrations", "platform.audit", "platform.breaches", "platform.billing"];

/** A permission, checked against where the person is working: an operator, or Londa's own side. */
export function canHere(roles: readonly Role[], permission: Permission, orgKind: string): boolean {
  if (PLATFORM_SIDE_ONLY.includes(permission) && orgKind !== "platform") return false;
  return can(roles, permission);
}

/** As canHere, by the person's roles alone: which screens they are shown, read-only or not. */
export function holdsHere(roles: readonly Role[], permission: Permission, orgKind: string): boolean {
  if (PLATFORM_SIDE_ONLY.includes(permission) && orgKind !== "platform") return false;
  return holds(roles, permission);
}

/** Roles that must sign in with an authenticator app as well as a password (ROADMAP.md Phase 10). */
export const TWO_FACTOR_ROLES: readonly Role[] = ["protection_officer", "operator_admin", "platform_admin"];

export function needsTwoFactor(roles: readonly Role[]): boolean {
  return roles.some((r) => TWO_FACTOR_ROLES.includes(r));
}

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

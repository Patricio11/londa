// Who can do what (ROADMAP.md, Appendix F). The server checks these. The screen only follows.

export const ROLES = [
  "retention_lead",
  "protection_officer",
  "operator_admin",
  "viewer",
  "platform_admin",
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  retention_lead: "Retention lead",
  protection_officer: "Protection officer",
  operator_admin: "Operator admin",
  viewer: "Viewer",
  platform_admin: "Platform admin",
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
  | "team_and_settings.manage";

const GRANTS: Record<Exclude<Role, "platform_admin">, readonly Permission[]> = {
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
  ],
  viewer: ["desk.see", "protect.reasons", "evidence_and_audit.read"],
};

/**
 * Someone holding two roles gets the wider view of the two. Platform admin holds no operator
 * permission here: platform access to an operator's data is its own audited path (Part B).
 */
export function can(roles: readonly Role[], permission: Permission): boolean {
  return roles.some((role) => role !== "platform_admin" && GRANTS[role].includes(permission));
}

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

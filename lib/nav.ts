// The rail (DESIGN.md 5.1). One list. Role scoping removes items, it never disables them.

import { can, type Permission, type Role } from "@/lib/guard/roles";

export type NavGroup = "Work" | "Records" | "Setup" | "Platform";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  group: NavGroup;
  /** Any one of these lets the item show. */
  needs: readonly Permission[];
  /** The roadmap phase that builds the screen. */
  phase: number;
}

export const NAV: readonly NavItem[] = [
  { id: "desk", label: "Desk", href: "/desk", group: "Work", needs: ["desk.see"], phase: 0 },
  { id: "keep", label: "Keep", href: "/keep", group: "Work", needs: ["keep.read"], phase: 4 },
  { id: "protect", label: "Protect", href: "/protect", group: "Work", needs: ["protect.read"], phase: 4 },
  { id: "lists", label: "Promo lists", href: "/lists", group: "Work", needs: ["lists.build_and_export"], phase: 5 },
  { id: "players", label: "Players", href: "/players", group: "Records", needs: ["player.open"], phase: 2 },
  { id: "consent", label: "Consent", href: "/consent", group: "Records", needs: ["consent.read"], phase: 5 },
  { id: "exclusions", label: "Exclusions", href: "/exclusions", group: "Records", needs: ["exclusions.read"], phase: 5 },
  { id: "sent", label: "Messages sent", href: "/sent", group: "Records", needs: ["evidence_and_audit.read"], phase: 9 },
  { id: "evidence", label: "Evidence", href: "/evidence", group: "Records", needs: ["evidence_and_audit.read"], phase: 7 },
  { id: "audit", label: "Audit", href: "/audit", group: "Records", needs: ["evidence_and_audit.read"], phase: 7 },
  { id: "imports", label: "Imports", href: "/imports", group: "Setup", needs: ["imports.run"], phase: 1 },
  { id: "rules", label: "Rules", href: "/rules", group: "Setup", needs: ["rules.change"], phase: 8 },
  { id: "team", label: "Team", href: "/team", group: "Setup", needs: ["team_and_settings.manage"], phase: 10 },
  { id: "settings", label: "Settings", href: "/settings", group: "Setup", needs: ["team_and_settings.manage"], phase: 10 },
  { id: "requests", label: "Requests", href: "/requests", group: "Setup", needs: ["requests.read"], phase: 9 },
  { id: "platform", label: "Requests to decide", href: "/requests", group: "Platform", needs: ["platform.requests"], phase: 9 },
];

export const NAV_GROUPS: readonly NavGroup[] = ["Work", "Records", "Setup", "Platform"];

export function navFor(roles: readonly Role[]): NavItem[] {
  return NAV.filter((item) => item.needs.some((p) => can(roles, p)));
}

export function navItemById(id: string): NavItem | undefined {
  return NAV.find((item) => item.id === id);
}

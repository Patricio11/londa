// The rail (DESIGN.md 5.1). One list. Role scoping removes items, it never disables them.

import { holdsHere, type Permission, type Role } from "@/lib/guard/roles";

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
  /** The name in the phone's tab bar, where the label would be cut. */
  short?: string;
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
  { id: "audit", label: "Audit", href: "/audit", group: "Records", needs: ["evidence_and_audit.read", "platform.audit"], phase: 7 },
  { id: "imports", label: "Imports", href: "/imports", group: "Setup", needs: ["imports.run"], phase: 1 },
  { id: "connectors", label: "Connectors", href: "/connectors", group: "Setup", needs: ["imports.run"], phase: 14 },
  { id: "rules", label: "Rules", href: "/rules", group: "Setup", needs: ["rules.change"], phase: 8 },
  { id: "team", label: "Team", href: "/team", group: "Setup", needs: ["team_and_settings.manage"], phase: 10 },
  { id: "settings", label: "Settings", href: "/settings", group: "Setup", needs: ["team_and_settings.manage"], phase: 10 },
  { id: "requests", label: "Requests", href: "/requests", group: "Setup", needs: ["requests.read"], phase: 9 },
  { id: "billing", label: "Billing", href: "/billing", group: "Setup", needs: ["billing.read"], phase: 15 },
  { id: "overview", label: "Overview", href: "/platform/overview", group: "Platform", needs: ["platform.operators"], phase: 12 },
  { id: "platform", label: "Requests to decide", short: "Requests", href: "/requests", group: "Platform", needs: ["platform.requests"], phase: 9 },
  { id: "operators", label: "Operators", href: "/platform/operators", group: "Platform", needs: ["platform.operators"], phase: 10 },
  { id: "pilots", label: "Pilots", href: "/platform/pilots", group: "Platform", needs: ["platform.operators"], phase: 13 },
  { id: "people", label: "People", href: "/platform/people", group: "Platform", needs: ["platform.operators"], phase: 12 },
  { id: "work", label: "Background work", short: "Work", href: "/platform/work", group: "Platform", needs: ["platform.operators"], phase: 12 },
  { id: "platform-team", label: "Londa's team", short: "Team", href: "/platform/team", group: "Platform", needs: ["platform.operators"], phase: 12 },
  { id: "platform-billing", label: "Plans and billing", short: "Billing", href: "/platform/billing", group: "Platform", needs: ["platform.billing"], phase: 15 },
  { id: "integrations", label: "Integrations", href: "/platform/integrations", group: "Platform", needs: ["platform.integrations"], phase: 10 },
  { id: "breaches", label: "Breach register", short: "Breaches", href: "/platform/breaches", group: "Platform", needs: ["platform.breaches"], phase: 12 },
];

export const NAV_GROUPS: readonly NavGroup[] = ["Work", "Records", "Setup", "Platform"];

/** The rail for these roles, where the person is working: an operator, or Londa's own side. */
export function navFor(roles: readonly Role[], orgKind = "operator"): NavItem[] {
  // By the roles alone: a read-only operator still sees every screen its roles give, with the controls held back.
  const items = NAV.filter((item) => item.needs.some((p) => holdsHere(roles, p, orgKind)));
  // On Londa's own side the platform comes first, so a phone's tab bar opens on the overview.
  return orgKind === "platform" ? [...items.filter((i) => i.group === "Platform"), ...items.filter((i) => i.group !== "Platform")] : items;
}

export function navItemById(id: string): NavItem | undefined {
  return NAV.find((item) => item.id === id);
}

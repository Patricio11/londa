import { can } from "@/lib/guard/roles";
import type { Session } from "@/lib/session";

/** What the signed-in person may do with a row, worked out once on the server. */
export function rowPowers(session: Session, current: boolean) {
  const owners = (permission: "keep.work" | "protect.work") =>
    session.members.filter((m) => can(m.roles, permission)).map((m) => ({ id: m.id, name: m.displayName, initials: m.initials }));
  const roles = session.member.roles;
  return {
    openPlayers: can(roles, "player.open"),
    workKeep: can(roles, "keep.work"),
    workProtect: can(roles, "protect.work"),
    keepOwners: owners("keep.work"),
    protectOwners: owners("protect.work"),
    current,
  };
}

import { describe, expect, it } from "vitest";
import { can } from "@/lib/guard/roles";
import { navFor } from "@/lib/nav";

const ids = (roles: Parameters<typeof navFor>[0]) => navFor(roles).map((i) => i.id);

describe("who can do what (Appendix F)", () => {
  it("lets only a protection officer release a lock or sign a pack", () => {
    expect(can(["protection_officer"], "lock.release")).toBe(true);
    expect(can(["protection_officer"], "pack.sign")).toBe(true);
    for (const role of ["retention_lead", "operator_admin", "viewer"] as const) {
      expect(can([role], "lock.release")).toBe(false);
      expect(can([role], "pack.sign")).toBe(false);
    }
  });

  it("keeps a protection officer away from promo lists and a retention lead away from harm reasons", () => {
    expect(can(["protection_officer"], "lists.build_and_export")).toBe(false);
    expect(can(["retention_lead"], "protect.reasons")).toBe(false);
    expect(can(["retention_lead"], "player.open_locked_in_full")).toBe(false);
  });

  it("lets only the operator admin import files", () => {
    expect(can(["operator_admin"], "imports.run")).toBe(true);
    expect(can(["protection_officer"], "imports.run")).toBe(false);
    expect(can(["retention_lead"], "imports.run")).toBe(false);
  });

  it("gives someone with two roles the wider view of the two", () => {
    const both = ["retention_lead", "protection_officer"] as const;
    expect(can(both, "lists.build_and_export")).toBe(true);
    expect(can(both, "lock.release")).toBe(true);
  });

  it("gives a platform admin no operator permission by role alone", () => {
    expect(can(["platform_admin"], "desk.see")).toBe(false);
    expect(can(["platform_admin"], "player.open")).toBe(false);
    expect(can(["platform_admin"], "platform.requests")).toBe(true);
    for (const role of ["retention_lead", "protection_officer", "operator_admin", "viewer"] as const) expect(can([role], "platform.requests")).toBe(false);
  });

  it("shows each role the right rail", () => {
    expect(ids(["viewer"])).toEqual(["desk", "sent", "evidence", "audit"]);
    expect(ids(["retention_lead"])).toEqual(["desk", "keep", "protect", "lists", "players", "consent"]);
    expect(ids(["protection_officer"])).toEqual(["desk", "keep", "protect", "players", "consent", "exclusions", "sent", "evidence", "audit", "rules", "requests"]);
    expect(ids(["operator_admin"])).toHaveLength(17);
    expect(ids(["operator_admin"])).toContain("billing");
    // Read-only: the same rail, so everything can still be read. What may be done is held back by `can`.
    expect(ids(["operator_admin", "read_only"])).toEqual(ids(["operator_admin"]));
    expect(ids(["operator_admin"])).toContain("connectors");
    expect(ids(["retention_lead"])).not.toContain("connectors");
    expect(ids(["platform_admin"])).toEqual(["platform"]);
  });
});

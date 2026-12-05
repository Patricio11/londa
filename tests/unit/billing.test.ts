// Plans and billing, the parts that only think: an invoice's sums, a pilot's days and reminders,
// which plan a number of active players falls in, and what must be filled in before invoicing.

import { describe, expect, it } from "vitest";
import {
  averageActive, centsOf, daysLeft, discountCents, isVatRegistered, lastDayOf, type LondaConfig, missingToInvoice, monthLines, percentWords, pilotEnd, type Plan, planFor, planTrouble, rangeWords,
  reminderDue, standingWords, type Standing, sumsOf,
} from "@/lib/billing/words";
import { THIN } from "@/lib/format";
import { parseMonth } from "@/lib/pack/month";
import { can, holds, type Permission, READ_ONLY, type Role, STOPPED_WHEN_READ_ONLY } from "@/lib/guard/roles";
import { dayFromIso, isoOfDay } from "@/lib/week";

const at = (iso: string) => new Date(iso);
const plan = (name: string, minPlayers: number, maxPlayers: number | null, rands: number, status: Plan["status"] = "live"): Plan => ({ id: name, name, minPlayers, maxPlayers, monthlyCents: rands * 100, status });
const PLANS = [plan("Starter", 0, 20000, 15000), plan("Standard", 20000, 75000, 28000), plan("Large", 75000, null, 45000)];
const config = (o: Partial<LondaConfig> = {}): LondaConfig => ({ details: {}, pilotDays: 60, termsDays: null, vatBp: 1500, plansShown: false, updatedAt: null, updatedBy: null, ...o });
const FULL = { legalName: "Londa (Pty) Ltd", registration: "2026/000000/07", address: "1 Sample Street", email: "accounts@londa.example", bankName: "Sample Bank", bankHolder: "Londa (Pty) Ltd", bankAccount: "0000000000", bankBranch: "000000" };

describe("an invoice's sums", () => {
  it("adds VAT on the subtotal, to the cent, only when Londa has a VAT number", () => {
    const lines = [{ text: "Londa, December 2026", cents: 1500000 }];
    expect(sumsOf(lines, 1500, true)).toEqual({ subtotalCents: 1500000, vatBp: 1500, vatCents: 225000, totalCents: 1725000 });
    expect(sumsOf(lines, 1500, false)).toEqual({ subtotalCents: 1500000, vatBp: 0, vatCents: 0, totalCents: 1500000 });
  });

  it("rounds half a cent up and never makes a fraction", () => {
    expect(sumsOf([{ text: "x", cents: 3 }], 1500, true).vatCents).toBe(0);
    expect(sumsOf([{ text: "x", cents: 10 }], 1500, true).vatCents).toBe(2);
    expect(sumsOf([{ text: "x", cents: 333333 }], 1550, true).vatCents).toBe(51667);
    expect(discountCents(1500000, 40)).toBe(600000);
    expect(Number.isInteger(discountCents(999999, 33))).toBe(true);
  });

  it("draws a month's lines from the terms: the fee once, the month, the discount while it lasts", () => {
    const terms = { monthlyCents: 1500000, discountPercent: 40, discountUntil: "2027-11", setupFeeCents: 1000000 };
    const first = monthLines(terms, parseMonth("2026-12")!, { planName: "Starter", withSetupFee: true });
    expect(first).toEqual([
      { text: "Setup, once", cents: 1000000 },
      { text: "Londa, Starter plan, December 2026", cents: 1500000 },
      { text: "Less 40%, as agreed, to November 2027", cents: -600000 },
    ]);
    const later = monthLines(terms, parseMonth("2027-12")!, { planName: "Starter", withSetupFee: false });
    expect(later).toEqual([{ text: "Londa, Starter plan, December 2027", cents: 1500000 }]);
    expect(monthLines({ ...terms, discountUntil: null }, parseMonth("2030-01")!, { planName: null, withSetupFee: false })).toHaveLength(2);
  });

  it("reads rands as they are typed", () => {
    expect(centsOf("15000")).toBe(1500000);
    expect(centsOf(`R${THIN}15${THIN}000.50`)).toBe(1500050);
    expect(centsOf("R15,000")).toBe(1500000);
    expect(centsOf("12,5")).toBe(1250);
    expect(centsOf("-600")).toBe(-60000);
    expect(centsOf("fifteen")).toBeNull();
    expect(centsOf("1.234")).toBeNull();
    expect(percentWords(1500)).toBe("15%");
    expect(percentWords(1550)).toBe("15.5%");
  });
});

describe("a pilot", () => {
  const first = dayFromIso("2026-12-03");
  const ends = pilotEnd(first, 60);

  it("of 60 days from 3 December ends at the end of 31 January", () => {
    expect(isoOfDay(lastDayOf(ends))).toBe("2027-01-31");
    expect(ends.toISOString()).toBe("2027-01-31T22:00:00.000Z");
  });

  it("counts the days to go, today included", () => {
    expect(daysLeft(ends, at("2026-12-03T08:00:00+02:00"))).toBe(60);
    expect(daysLeft(ends, at("2027-01-31T23:59:00+02:00"))).toBe(1);
    expect(daysLeft(ends, at("2027-02-01T00:00:00+02:00"))).toBe(0);
  });

  it("is reminded once at 14, 7 and 1 days, and not before", () => {
    expect(reminderDue(ends, at("2027-01-17T09:00:00+02:00"), null)).toBeNull();
    expect(reminderDue(ends, at("2027-01-18T09:00:00+02:00"), null)).toBe(14);
    expect(reminderDue(ends, at("2027-01-19T09:00:00+02:00"), 14)).toBeNull();
    expect(reminderDue(ends, at("2027-01-25T09:00:00+02:00"), 14)).toBe(7);
    expect(reminderDue(ends, at("2027-01-31T09:00:00+02:00"), 7)).toBe(1);
    expect(reminderDue(ends, at("2027-01-31T09:00:00+02:00"), 1)).toBeNull();
    // Met for the first time with two days to go: one reminder, the nearest mark reached.
    expect(reminderDue(ends, at("2027-01-30T09:00:00+02:00"), null)).toBe(7);
    expect(reminderDue(ends, at("2027-02-01T09:00:00+02:00"), null)).toBeNull();
  });

  it("is said in a sentence", () => {
    const standing = { stage: "pilot", pilotEndsAt: ends } as Standing;
    expect(standingWords(standing, at("2027-01-25T09:00:00+02:00"))).toBe("On the pilot, free of charge, until the end of Sun 31 Jan 2027: 7 days to go.");
    expect(standingWords(null, at("2027-01-25T09:00:00+02:00"))).toBe("No terms have been set yet.");
  });
});

describe("plans", () => {
  it("go by active players, and the upper end belongs to the next plan", () => {
    expect(planFor(PLANS, 0)?.name).toBe("Starter");
    expect(planFor(PLANS, 19999)?.name).toBe("Starter");
    expect(planFor(PLANS, 20000)?.name).toBe("Standard");
    expect(planFor(PLANS, 75000)?.name).toBe("Large");
    expect(planFor(PLANS, 400000)?.name).toBe("Large");
  });

  it("never count a draft or a retired plan", () => {
    expect(planFor(PLANS.map((p) => ({ ...p, status: "draft" as const })), 100)).toBeNull();
  });

  it("say when they leave a gap or overlap", () => {
    expect(planTrouble(PLANS)).toEqual([]);
    expect(planTrouble([PLANS[0]!, plan("Standard", 25000, 75000, 28000)])[0]).toContain("No plan covers");
    expect(planTrouble([PLANS[0]!, plan("Standard", 15000, 75000, 28000)])[0]).toContain("overlap");
    expect(planTrouble([plan("Open", 0, null, 1), plan("Above", 10, null, 2)])[0]).toContain("no upper end");
  });

  it("are worded by their range", () => {
    expect(rangeWords(PLANS[0]!)).toBe(`Up to 20${THIN}000`);
    expect(rangeWords(PLANS[1]!)).toBe(`20${THIN}000 to 75${THIN}000`);
    expect(rangeWords(PLANS[2]!)).toBe(`75${THIN}000 and more`);
  });

  it("average the newest three months counted", () => {
    expect(averageActive([])).toBeNull();
    expect(averageActive([{ month: "2026-11", activePlayers: 100 }])).toEqual({ players: 100, over: 1 });
    expect(averageActive([{ month: "2026-08", activePlayers: 9000 }, { month: "2026-11", activePlayers: 100 }, { month: "2026-10", activePlayers: 200 }, { month: "2026-09", activePlayers: 301 }])).toEqual({ players: 200, over: 3 });
  });
});

describe("Londa's own details", () => {
  it("must be complete before an invoice is issued", () => {
    expect(missingToInvoice(config())).toContain("Company name");
    expect(missingToInvoice(config())).toContain("Days to pay");
    expect(missingToInvoice(config({ details: FULL, termsDays: 7 }))).toEqual([]);
  });

  it("carry VAT only with a VAT number", () => {
    expect(isVatRegistered(config({ details: FULL }))).toBe(false);
    expect(isVatRegistered(config({ details: { ...FULL, vatNumber: "4000000000" } }))).toBe(true);
  });
});

describe("read-only", () => {
  const ALL: Permission[] = ["desk.see", "keep.read", "keep.work", "protect.read", "protect.reasons", "protect.work", "player.open", "player.open_locked_in_full", "lists.build_and_export", "lock.release", "review.place_or_end", "rules.change", "pack.sign", "imports.run", "evidence_and_audit.read", "consent.read", "exclusions.read", "team_and_settings.manage", "requests.read", "billing.read"];
  const admin: Role[] = ["operator_admin"];
  const held: Role[] = ["operator_admin", READ_ONLY];

  it("takes away everything that brings something in, sends something out, records work or changes a setting", () => {
    for (const p of STOPPED_WHEN_READ_ONLY) expect(can(held, p), p).toBe(false);
    expect([...STOPPED_WHEN_READ_ONLY].sort()).toEqual(["imports.run", "keep.work", "lists.build_and_export", "lock.release", "protect.work", "review.place_or_end", "rules.change", "team_and_settings.manage"]);
  });

  it("leaves every way of reading exactly as it was", () => {
    for (const p of ALL.filter((p) => !STOPPED_WHEN_READ_ONLY.includes(p))) expect(can(held, p), p).toBe(can(admin, p));
    expect(can(held, "evidence_and_audit.read")).toBe(true);
    expect(can(held, "player.open")).toBe(true);
    expect(can(held, "billing.read")).toBe(true);
  });

  it("still knows what the person's roles are, for showing a screen with its controls held back", () => {
    expect(holds(held, "team_and_settings.manage")).toBe(true);
    expect(holds(["viewer", READ_ONLY], "team_and_settings.manage")).toBe(false);
  });
});

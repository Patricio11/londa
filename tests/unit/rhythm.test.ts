// The weekly rhythm's parts that only think: what the Monday email says to each role, when it is
// due, which month's pack is due, and how often a key may ask.

import { beforeEach, describe, expect, it } from "vitest";
import { THIN } from "@/lib/format";
import { forgetAsks, mayAsk, PLAYERS_PER_MINUTE } from "@/lib/api/limit";
import { monthBefore } from "@/lib/pack/month";
import { type WeekFacts, weeklyBody, weeklyDue, weeklySubject } from "@/lib/rhythm/words";
import { dayFromIso, weekAt } from "@/lib/week";

const at = (iso: string) => new Date(iso);
const WEEK = weekAt(at("2026-12-03T08:00:00+02:00"));
const SEAL = "a".repeat(64);

const facts = (o: Partial<WeekFacts> = {}): WeekFacts => ({
  operator: "Second Bookmaker",
  week: WEEK,
  freshness: "Data to Sun 29 Nov · imported today",
  scored: true,
  keep: { total: 1240, veryLikely: 300, likely: 940, open: 1100 },
  protect: { total: 47, actNow: 5, concern: 12, watch: 30 },
  locked: 61,
  unsignedPacks: [],
  connectorsInTrouble: 0,
  anchors: [{ day: "2026-12-02", entries: 1532, seal: SEAL }],
  origin: "https://londa.example",
  ...o,
});

describe("the Monday email", () => {
  it("names the week in its subject", () => {
    expect(weeklySubject(facts())).toBe("Londa, week 49: 30 Nov to 6 Dec");
  });

  it("gives an operator admin both lists, the seal and the link", () => {
    const body = weeklyBody(facts(), { name: "Thabo L", roles: ["operator_admin"] });
    expect(body).toContain("Good morning Thabo L.");
    expect(body).toContain("Second Bookmaker, Week 49: 30 Nov to 6 Dec.");
    expect(body).toContain("47 players on Protect: 5 at Act now, 12 at Concern, 30 at Watch.");
    expect(body).toContain("61 players are locked from promotion.");
    expect(body).toContain(`1${THIN}240 players on Keep: 300 very likely to leave, 940 likely. 1${THIN}100 are open to contact.`);
    expect(body).toContain(`Wed 2 Dec 2026: 1${THIN}532 entries, seal ${SEAL}`);
    expect(body).toContain("https://londa.example/desk");
    expect(body).toContain("No player is named in this email, and none ever will be.");
  });

  it("gives a retention lead the lists and not the audit seal", () => {
    const body = weeklyBody(facts(), { name: "Lerato M", roles: ["retention_lead"] });
    expect(body).toContain("on Keep");
    expect(body).toContain("on Protect");
    expect(body).not.toContain("seal");
  });

  it("gives a viewer the seal and neither list", () => {
    const body = weeklyBody(facts(), { name: "Sam V", roles: ["viewer"] });
    expect(body).not.toContain("on Keep");
    expect(body).not.toContain("on Protect");
    expect(body).toContain(`seal ${SEAL}`);
  });

  it("says so when the week's lists have not been made, and counts nothing", () => {
    const body = weeklyBody(facts({ scored: false, freshness: "Import due · data to Sun 22 Nov" }), { name: "Thabo L", roles: ["operator_admin"] });
    expect(body).toContain("This week's lists have not been made yet, because the files for last week have not been imported.");
    expect(body).toContain("Import due · data to Sun 22 Nov.");
    expect(body).not.toContain("on Protect");
    expect(body).not.toContain("on Keep");
  });

  it("tells those who sign, and the admins, of a pack that waits", () => {
    const f = facts({ unsignedPacks: ["November 2026"] });
    expect(weeklyBody(f, { name: "Nomsa D", roles: ["protection_officer"] })).toContain("The pack for November 2026 is generated and waits for a protection officer's signature.");
    expect(weeklyBody(f, { name: "Thabo L", roles: ["operator_admin"] })).toContain("The pack for November 2026 is generated");
    expect(weeklyBody(f, { name: "Lerato M", roles: ["retention_lead"] })).not.toContain("pack");
    expect(weeklyBody(facts({ unsignedPacks: ["October 2026", "November 2026"] }), { name: "Nomsa D", roles: ["protection_officer"] })).toContain(
      "The packs for October 2026 and November 2026 are generated and wait for a protection officer's signature.",
    );
  });

  it("tells only those who run imports of a connector in trouble", () => {
    const f = facts({ connectorsInTrouble: 1 });
    expect(weeklyBody(f, { name: "Thabo L", roles: ["operator_admin"] })).toContain("1 connector cannot be read, or has files missing that were due.");
    expect(weeklyBody(f, { name: "Nomsa D", roles: ["protection_officer"] })).not.toContain("connector");
  });

  it("uses words where a count is one or none", () => {
    const body = weeklyBody(facts({ protect: { total: 0, actNow: 0, concern: 0, watch: 0 }, keep: { total: 0, veryLikely: 0, likely: 0, open: 0 }, locked: 1 }), { name: "Thabo L", roles: ["operator_admin"] });
    expect(body).toContain("Nobody is on Protect this week.");
    expect(body).toContain("Nobody is on Keep this week.");
    expect(body).toContain("1 player is locked from promotion.");
  });

  it("says where to look in words when Londa's own address is not known", () => {
    expect(weeklyBody(facts({ origin: null }), { name: "Thabo L", roles: ["operator_admin"] })).toContain("Open the Desk in Londa.");
  });
});

describe("when the Monday email is due", () => {
  it("is Monday at the chosen time, in South African time", () => {
    expect(weeklyDue(WEEK, "07:00")).toEqual(at("2026-11-30T07:00:00+02:00"));
    expect(weeklyDue(WEEK, "00:00")).toEqual(at("2026-11-29T22:00:00Z"));
    expect(weeklyDue(WEEK, "18:30")).toEqual(at("2026-11-30T18:30:00+02:00"));
  });
});

describe("which month's pack is due", () => {
  it("is the month before, across a year's end too", () => {
    expect(monthBefore(dayFromIso("2026-12-01")).id).toBe("2026-11");
    expect(monthBefore(dayFromIso("2026-12-31")).id).toBe("2026-11");
    expect(monthBefore(dayFromIso("2027-01-01")).id).toBe("2026-12");
    expect(monthBefore(dayFromIso("2026-03-01")).label).toBe("February 2026");
  });
});

describe("how often a key may ask", () => {
  beforeEach(forgetAsks);
  const NOW = at("2026-12-03T08:00:10+02:00");

  it("counts the players asked about within a minute, and starts again with the next", () => {
    expect(mayAsk("key:a", PLAYERS_PER_MINUTE - 1, NOW)).toBe(true);
    expect(mayAsk("key:a", 1, NOW)).toBe(true);
    expect(mayAsk("key:a", 1, NOW)).toBe(false);
    expect(mayAsk("key:a", 1, at("2026-12-03T08:00:59+02:00"))).toBe(false);
    expect(mayAsk("key:a", 1, at("2026-12-03T08:01:00+02:00"))).toBe(true);
  });

  it("counts each key by itself", () => {
    expect(mayAsk("key:a", PLAYERS_PER_MINUTE, NOW)).toBe(true);
    expect(mayAsk("key:a", 1, NOW)).toBe(false);
    expect(mayAsk("key:b", 1, NOW)).toBe(true);
  });

  it("refuses one question larger than the whole allowance", () => {
    expect(mayAsk("key:a", PLAYERS_PER_MINUTE + 1, NOW)).toBe(false);
  });
});

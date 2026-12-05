// The parts of a connector that only think: when it looks, when files are due, where it may reach,
// what a pasted key is, which names are still being written, and when a checked file is held.

import ssh2 from "ssh2";
import { afterEach, describe, expect, it } from "vitest";
import { makeKeyPair, privateKeyProblem, readPublicKey } from "@/lib/connectors/keys";
import { isUnfinishedName, whyHeld } from "@/lib/connectors/judge";
import { hostProblem, isPrivateAddress } from "@/lib/connectors/net";
import { daysWords, dueMoments, dueWords, lookWords, nextLook, readSchedule } from "@/lib/connectors/schedule";
import type { CheckResult } from "@/lib/import/check";

const at = (iso: string) => new Date(iso);
// Thu 3 Dec 2026, 08:00 in South Africa.
const NOW = at("2026-12-03T08:00:00+02:00");

describe("when a connector looks", () => {
  const hourly = readSchedule({ every: "60m" });

  it("looks in a drop folder every five minutes, whatever the schedule says", () => {
    expect(nextLook("drop", readSchedule({ every: "daily", at: "02:00" }), NOW).toISOString()).toBe(at("2026-12-03T08:05:00+02:00").toISOString());
  });

  it("goes to an operator's server every 15 minutes, every hour, or once a day", () => {
    expect(nextLook("pull", readSchedule({ every: "15m" }), NOW)).toEqual(at("2026-12-03T08:15:00+02:00"));
    expect(nextLook("pull", hourly, NOW)).toEqual(at("2026-12-03T09:00:00+02:00"));
    expect(nextLook("pull", readSchedule({ every: "daily", at: "09:30" }), NOW)).toEqual(at("2026-12-03T09:30:00+02:00"));
    // Its time today has passed: tomorrow, in South African time.
    expect(nextLook("pull", readSchedule({ every: "daily", at: "02:00" }), NOW)).toEqual(at("2026-12-04T02:00:00+02:00"));
    expect(nextLook("pull", readSchedule({ every: "daily", at: "08:00" }), NOW)).toEqual(at("2026-12-04T08:00:00+02:00"));
  });

  it("tries again sooner after a look that failed, and never later than the schedule", () => {
    expect(nextLook("pull", hourly, NOW, false)).toEqual(at("2026-12-03T08:15:00+02:00"));
    expect(nextLook("pull", readSchedule({ every: "daily", at: "02:00" }), NOW, false)).toEqual(at("2026-12-03T08:15:00+02:00"));
    expect(nextLook("pull", readSchedule({ every: "daily", at: "08:05" }), NOW, false)).toEqual(at("2026-12-03T08:05:00+02:00"));
  });

  it("says it in words", () => {
    expect(lookWords("drop", hourly)).toBe("Londa looks in the folder every 5 minutes.");
    expect(lookWords("pull", readSchedule({ every: "daily", at: "02:00" }))).toBe("Londa goes to your server once a day, at 02:00.");
  });
});

describe("a schedule as stored", () => {
  it("falls back to the quiet choice for anything missing or malformed", () => {
    expect(readSchedule(null)).toEqual({ every: "60m", at: "02:00", due: null, onUnreadable: "hold" });
    expect(readSchedule({ every: "1s", at: "25:00", onUnreadable: "anything", due: { days: [1], by: "7am", kinds: ["bets"] } })).toEqual({ every: "60m", at: "02:00", due: null, onUnreadable: "hold" });
  });

  it("keeps only real days and real kinds of file, and no due time without both", () => {
    expect(readSchedule({ due: { days: [6, 0, 0, 9, -1, 1.5], by: "07:00", kinds: ["bets", "salaries", "players"] } }).due).toEqual({ days: [0, 6], by: "07:00", kinds: ["players", "bets"] });
    expect(readSchedule({ due: { days: [], by: "07:00", kinds: ["bets"] } }).due).toBeNull();
    expect(readSchedule({ due: { days: [0], by: "07:00", kinds: ["salaries"] } }).due).toBeNull();
  });
});

describe("when files are due", () => {
  it("finds the newest due time that has passed and the one before it", () => {
    const daily = { days: [0, 1, 2, 3, 4, 5, 6], by: "07:00", kinds: ["bets" as const] };
    expect(dueMoments(daily, NOW)).toEqual({ last: at("2026-12-03T07:00:00+02:00"), previous: at("2026-12-02T07:00:00+02:00") });
    // Before today's time: yesterday's is the newest.
    expect(dueMoments(daily, at("2026-12-03T06:59:00+02:00"))).toEqual({ last: at("2026-12-02T07:00:00+02:00"), previous: at("2026-12-01T07:00:00+02:00") });
    // Exactly at the time, it has passed.
    expect(dueMoments(daily, at("2026-12-03T07:00:00+02:00"))!.last).toEqual(at("2026-12-03T07:00:00+02:00"));
  });

  it("skips the days nothing is due on", () => {
    // Mondays only. 3 Dec 2026 is a Thursday.
    expect(dueMoments({ days: [0], by: "06:00", kinds: ["bets"] }, NOW)).toEqual({ last: at("2026-11-30T06:00:00+02:00"), previous: at("2026-11-23T06:00:00+02:00") });
    expect(dueMoments({ days: [0, 4], by: "06:00", kinds: ["bets"] }, NOW)).toEqual({ last: at("2026-11-30T06:00:00+02:00"), previous: at("2026-11-27T06:00:00+02:00") });
  });

  it("uses the South African day, not the instant's own", () => {
    // 23:30 UTC on Wednesday is 01:30 on Thursday in South Africa: Thursday's 01:00 has passed.
    expect(dueMoments({ days: [3], by: "01:00", kinds: ["bets"] }, at("2026-12-02T23:30:00Z"))!.last).toEqual(at("2026-12-03T01:00:00+02:00"));
  });

  it("says it in words", () => {
    expect(daysWords([0, 1, 2, 3, 4])).toBe("every weekday");
    expect(daysWords([0, 2])).toBe("every Monday and Wednesday");
    expect(dueWords({ days: [0, 1, 2, 3, 4, 5, 6], by: "07:00", kinds: ["players", "bets"] })).toBe("Files are due every day by 07:00: players and bets.");
    expect(dueWords(null)).toBe("No due time is set, so nobody is told when files do not come.");
  });
});

describe("where a fetch may reach", () => {
  afterEach(() => {
    delete process.env.LONDA_CONNECTOR_PRIVATE;
  });

  it("never this machine, a private network, or a host's metadata service", () => {
    for (const ip of ["127.0.0.1", "10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fc00::1", "fd12::1", "fe80::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:10.1.2.3", "not an address", ""]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
  });

  it("an address on the internet", () => {
    for (const ip of ["8.8.8.8", "102.68.98.1", "172.15.0.1", "172.32.0.1", "100.63.0.1", "2a00:1450:4009::200e", "::ffff:8.8.8.8"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  it("takes a server's name or address and nothing dressed up as one", () => {
    expect(hostProblem("sftp.example.co.za")).toBeNull();
    expect(hostProblem("41.0.0.1")).toBeNull();
    expect(hostProblem("")).toBe("Write the server's name or address.");
    for (const bad of ["sftp://sftp.example.co.za", "sftp.example.co.za/exports", "user@sftp.example.co.za", "sftp.example.co.za:22", "two words.co.za", "localhost", "-bad.example.com"]) {
      expect(hostProblem(bad), bad).toMatch(/not a server name/);
    }
  });

  it("takes a bare local name only where the tests say private servers are allowed", () => {
    process.env.LONDA_CONNECTOR_PRIVATE = "allow";
    expect(hostProblem("localhost")).toBeNull();
  });
});

describe("keys", () => {
  // Made here, at run time: no key is ever kept in a file of this project.
  const pair = makeKeyPair("unit test");

  it("makes a pair whose public half reads back, with the fingerprint OpenSSH would show", () => {
    expect(pair.publicKey.type).toBe("ssh-ed25519");
    expect(pair.publicKey.line).toBe(`ssh-ed25519 ${pair.publicKey.body}`);
    expect(pair.publicKey.fingerprint).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
    expect(privateKeyProblem(pair.privateKey)).toBeNull();
  });

  it("reads a pasted public key with or without its comment, and gives the same fingerprint", () => {
    const read = readPublicKey(`  ${pair.publicKey.line} someone@their-laptop \n`);
    expect(read).toEqual(pair.publicKey);
  });

  it("turns a private key away where a public one is asked for, and says which is which", () => {
    expect(readPublicKey(pair.privateKey)).toEqual({ error: expect.stringMatching(/^That is a private key\./) });
    expect(readPublicKey("")).toEqual({ error: "Paste the public key." });
    expect(readPublicKey("ssh-ed25519 short")).toEqual({ error: expect.stringMatching(/^That is not a public key\./) });
    expect(readPublicKey("ssh-dss " + "A".repeat(80))).toEqual({ error: expect.stringMatching(/^That is not a public key\./) });
    expect(readPublicKey("ssh-ed25519 " + "A".repeat(80))).toEqual({ error: expect.stringMatching(/could not be read/) });
    // One kind of key under another kind's name.
    expect(readPublicKey(`ssh-rsa ${pair.publicKey.body}`)).toEqual({ error: expect.stringMatching(/could not be read/) });
  });

  it("turns a public key, a locked key and nonsense away where a private one is asked for", () => {
    expect(privateKeyProblem(pair.publicKey.line)).toMatch(/^That is a public key\./);
    expect(privateKeyProblem("hello")).toMatch(/^That is not a private key Londa can read\./);
    const locked = ssh2.utils.generateKeyPairSync("ed25519", { passphrase: "a passphrase", cipher: "aes256-ctr", rounds: 16 });
    expect(privateKeyProblem(locked.private)).toMatch(/locked with a passphrase/);
  });
});

describe("files in the folder", () => {
  it("leaves alone a name that says the file is still being written", () => {
    for (const name of ["bets.csv.part", "bets.csv.PART", "bets.csv.tmp", "bets.csv.filepart", "bets.csv.uploading", ".bets.csv", "bets.csv~"]) {
      expect(isUnfinishedName(name), name).toBe(true);
    }
    for (const name of ["bets.csv", "bets-2026-12-01.csv", "part.csv", "tmp-bets.csv", "notes.txt"]) {
      expect(isUnfinishedName(name), name).toBe(false);
    }
  });
});

describe("whether a checked file is written with nobody looking", () => {
  const result = (o: Partial<CheckResult>): CheckResult => ({ rowsRead: 100, rowsOk: 100, rowsSetAside: 0, firstProblems: [], problemsByReason: [], pii: [], dataFrom: null, dataTo: null, ...o });

  it("is, when every row was read and every word is known", () => {
    expect(whyHeld(result({}), "hold")).toBeNull();
    expect(whyHeld(result({ unknownValues: [] }), "hold")).toBeNull();
  });

  it("is not, when it holds a word nobody has given a meaning, whatever the operator chose", () => {
    const unknownValues = [{ field: "status", value: "dormant", rows: 3 }] as unknown as CheckResult["unknownValues"];
    expect(whyHeld(result({ unknownValues }), "commit")).toMatch(/words Londa has not been told the meaning of/);
  });

  it("is not, when rows could not be read, unless the operator chose to have the rest written", () => {
    const some = result({ rowsOk: 39, rowsRead: 40, rowsSetAside: 1 });
    expect(whyHeld(some, "hold")).toBe("1 of its 40 rows could not be read. Look at them on the Imports screen, then write the rest or discard the file.");
    expect(whyHeld(some, "commit")).toBeNull();
  });

  it("is never, when there is nothing to write", () => {
    expect(whyHeld(result({ rowsRead: 0, rowsOk: 0 }), "commit")).toBe("It has a header line and no rows.");
    expect(whyHeld(result({ rowsRead: 12, rowsOk: 0, rowsSetAside: 12 }), "commit")).toBe("None of its rows could be read.");
  });
});

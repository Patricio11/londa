import { describe, expect, it } from "vitest";
import { FIELDS, type Mapping } from "@/lib/import/kinds";
import { detectKind, missingRequired, normalise, savedMappingFits, suggestMapping } from "@/lib/import/map";
import { looksLikeSaId, piiByHeader, PiiScanner, refusalText } from "@/lib/import/pii-guard";
import { validateRow } from "@/lib/import/validate";

const now = new Date("2026-12-03T08:00:00+02:00");
const identity = (kind: keyof typeof FIELDS): Mapping => Object.fromEntries(FIELDS[kind].map((f) => [f.name, f.name]));

describe("column matching", () => {
  it("normalises the names operators use", () => {
    expect(normalise("Player Code")).toBe("player_code");
    expect(normalise("playerCode")).toBe("player_code");
    expect(normalise("﻿Amount (cents)")).toBe("amount_cents");
  });

  it("matches by name and by the names a field is also known by", () => {
    const m = suggestMapping(["Txn ID", "Account", "Timestamp", "Amount", "Payment Method", "Result"], "deposits");
    expect(m).toEqual({ deposit_id: "Txn ID", player_code: "Account", at: "Timestamp", amount_cents: "Amount", method: "Payment Method", status: "Result" });
    expect(missingRequired("deposits", m)).toEqual([]);
  });

  it("says which required fields have no column", () => {
    const m = suggestMapping(["deposit_id", "player_code"], "deposits");
    expect(missingRequired("deposits", m)).toEqual(["When", "Amount (cents)", "Method", "Status"]);
  });

  it("prefers a saved mapping, and knows when it covers the file on its own", () => {
    const headers = ["ref", "who", "when", "cents", "how", "outcome"];
    const saved: Mapping = { deposit_id: "ref", player_code: "who", at: "when", amount_cents: "cents", method: "how", status: "outcome" };
    expect(suggestMapping(headers, "deposits", saved)).toEqual(saved);
    expect(savedMappingFits(headers, "deposits", saved)).toBe(true);
    expect(savedMappingFits(["ref", "who"], "deposits", saved)).toBe(false);
    expect(savedMappingFits(headers, "deposits", null)).toBe(false);
  });

  it("tells what a file holds from its name, then from its columns", () => {
    expect(detectKind("bets_2026_w48.csv", [])).toBe("bets");
    expect(detectKind("export.csv", ["withdrawal_id", "player_code", "requested_at", "amount_cents", "status", "completed_at"])).toBe("withdrawals");
    expect(detectKind("export.csv", ["a", "b"])).toBeNull();
  });
});

describe("the PII guard", () => {
  it("refuses columns named like personal detail, and names them", () => {
    const found = piiByHeader(["player_code", "First Name", "cell_number", "Email", "id_number", "street_address", "date_of_birth"]);
    expect(found.map((f) => [f.column, f.looksLike])).toEqual([
      ["First Name", "a name"],
      ["cell_number", "a phone number"],
      ["Email", "an email address"],
      ["id_number", "an ID number"],
      ["street_address", "an address"],
      ["date_of_birth", "a date of birth"],
    ]);
  });

  it("leaves every column of our own seven files alone", () => {
    for (const fields of Object.values(FIELDS)) {
      expect(piiByHeader(fields.map((f) => f.name))).toEqual([]);
      for (const f of fields) expect(piiByHeader([...(f.aka ?? [])])).toEqual([]);
    }
    expect(piiByHeader(["id", "file_name", "payment_method", "opt_in_channel"])).toEqual([]);
  });

  it("knows a South African ID number by its date and its check digit", () => {
    expect(looksLikeSaId("8001015009087")).toBe(true);
    expect(looksLikeSaId("8001015009086")).toBe(false); // wrong check digit
    expect(looksLikeSaId("8013015009087")).toBe(false); // month 13
    expect(looksLikeSaId("123")).toBe(false);
  });

  it("refuses a column by what is in it, whatever it is called", () => {
    const scanner = new PiiScanner(["player_code", "contact", "note", "ref"]);
    for (let i = 0; i < 50; i++) {
      scanner.row({ player_code: `P-${10000 + i}`, contact: `08${String(21234567 + i)}`, note: i % 2 ? `a${i}@example.co.za` : "", ref: "8001015009087" });
    }
    const found = scanner.findings();
    expect(found.map((f) => [f.column, f.looksLike])).toEqual([
      ["contact", "a phone number"],
      ["note", "an email address"],
      ["ref", "an ID number"],
    ]);
    expect(refusalText(found)).toContain('"contact" looks like a phone number (50 of its 50 values look like one)');
  });

  it("does not refuse a file over one odd value", () => {
    const scanner = new PiiScanner(["player_code", "amount_cents"]);
    for (let i = 0; i < 200; i++) scanner.row({ player_code: i === 3 ? "0821234567" : `P-${10000 + i}`, amount_cents: String(1000 + i) });
    expect(scanner.findings()).toEqual([]);
  });
});

describe("row validation", () => {
  const deposit = { deposit_id: "D-1", player_code: "P-10001", at: "2026-11-28T22:47:00+02:00", amount_cents: "10000", method: "voucher", status: "success" };
  const check = (change: Record<string, string>) => validateRow("deposits", { ...deposit, ...change }, identity("deposits"), now);

  it("accepts a good row and gives back typed values", () => {
    const r = check({});
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.row.amount_cents).toBe(10000);
      expect(r.row.at).toEqual(new Date("2026-11-28T20:47:00Z"));
    }
  });

  it.each([
    [{ amount_cents: "-5" }, 'Amount (cents) is not above zero: "-5"'],
    [{ amount_cents: "100.50" }, 'Amount (cents) is not a whole number of cents: "100.50"'],
    [{ amount_cents: "0" }, 'Amount (cents) is not above zero: "0"'],
    [{ at: "2026-11-28 22:47" }, 'When is not an ISO 8601 time with an offset, like 2026-11-28T22:47:00+02:00: "2026-11-28 22:47"'],
    [{ at: "2026-11-28T22:47:00" }, 'When is not an ISO 8601 time with an offset, like 2026-11-28T22:47:00+02:00: "2026-11-28T22:47:00"'],
    [{ at: "2026-13-45T22:47:00+02:00" }, 'When is not a real date: "2026-13-45T22:47:00+02:00"'],
    [{ at: "2027-03-01T10:00:00+02:00" }, "When is in the future"],
    [{ at: "1999-03-01T10:00:00+02:00" }, "When is before the year 2000"],
    [{ method: "bitcoin" }, 'Method is not one of: card, instant_eft, voucher, bank_transfer, wallet, branch_cash, other: "bitcoin"'],
    [{ player_code: "" }, "Player code is empty"],
  ])("sets %o aside: %s", (change, reason) => {
    expect(check(change)).toEqual({ ok: false, reason });
  });

  it("wants dates in order", () => {
    const w = { withdrawal_id: "W-1", player_code: "P-1", requested_at: "2026-11-28T10:00:00+02:00", amount_cents: "5000", status: "paid", completed_at: "2026-11-27T10:00:00+02:00" };
    expect(validateRow("withdrawals", w, identity("withdrawals"), now)).toEqual({ ok: false, reason: "Completed is before Requested" });
    expect(validateRow("withdrawals", { ...w, completed_at: "" , status: "pending"}, identity("withdrawals"), now).ok).toBe(true);
    expect(validateRow("withdrawals", { ...w, completed_at: "2026-11-29T10:00:00+02:00", status: "pending" }, identity("withdrawals"), now)).toEqual({
      ok: false, reason: "Status is pending but the withdrawal has a completed time",
    });
  });

  it("never reads an opt-in with no channel as consent, and lets a break end in the future", () => {
    const player = {
      player_code: "P-1", registered_at: "2025-01-01T10:00:00+02:00", status: "active", marketing_opt_in: "true", opt_in_channel: "none",
      opt_in_at: "", self_excluded: "false", exclusion_requested_at: "", exclusion_applied_at: "", exclusion_ends_at: "", break_until: "2027-01-01T00:00:00+02:00",
      deposit_limit_daily_cents: "", deposit_limit_monthly_cents: "",
    };
    expect(validateRow("players", player, identity("players"), now)).toEqual({ ok: false, reason: "Marketing opt-in is true but the opt-in channel is none" });
    expect(validateRow("players", { ...player, opt_in_channel: "sms" }, identity("players"), now).ok).toBe(true);
  });

  it("allows a zero payout on a lost bet, and reads a column under another name", () => {
    const bet = { Ticket: "B-1", Account: "P-1", When: "2026-11-28T10:00:00+02:00", Vertical: "sports", League: "PSL", Stake: "5000", Payout: "0", Settled: "", Bonus: "FALSE" };
    const mapping: Mapping = { bet_id: "Ticket", player_code: "Account", placed_at: "When", product: "Vertical", market_group: "League", stake_cents: "Stake", payout_cents: "Payout", settled_at: "Settled", funded_by_bonus: "Bonus" };
    const r = validateRow("bets", bet, mapping, now);
    expect(r.ok && r.row.payout_cents === 0 && r.row.funded_by_bonus === false && r.row.settled_at === null).toBe(true);
  });
});

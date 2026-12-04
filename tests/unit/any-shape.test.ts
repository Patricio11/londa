// Phase 10A.7: a file in any shape. Columns matched by meaning and by their values, times in any
// layout in the operator's zone, rand or cents, yes and no in the file's own words, and the
// operator's own words for Londa's values. The sample in another platform's shape reads row for
// row to the same values as the standard one.

import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { FIELDS, type Mapping } from "@/lib/import/kinds";
import { meaningOf, suggestMapping } from "@/lib/import/map";
import { Profiler } from "@/lib/import/profile";
import {
  detectDelimiter, guessMoneyUnit, guessTimeLayout, matchWord, readBool, readMoney, readTime, valueLabel, VALUE_WORDS, wordKey,
} from "@/lib/import/read";
import { cleanReading, suggestReading, unmatchedWords } from "@/lib/import/reading";
import { validateRow } from "@/lib/import/validate";
import { HEADERS, LINE, SAMPLE_FILES, type SampleFile } from "@/lib/sample/csv";
import { generateBookmaker } from "@/lib/sample/generate";
import type { Sink } from "@/lib/sample/ledger";
import { OPERATOR_HEADERS, reshape } from "@/lib/sample/reshape";
import { localDayOf } from "@/lib/week";

const ZONE = "Africa/Johannesburg";
const now = new Date("2026-12-03T08:00:00+02:00");
const at = (iso: string) => new Date(iso).getTime();

describe("reading values in the file's own shape", () => {
  it("finds the separator outside quotes", () => {
    expect(detectDelimiter("a,b,c")).toBe(",");
    expect(detectDelimiter("Customer No;Amount (ZAR);Result")).toBe(";");
    expect(detectDelimiter("a\tb\tc")).toBe("\t");
    expect(detectDelimiter("a|b|c")).toBe("|");
    expect(detectDelimiter('"x;y;z",b,c')).toBe(",");
  });

  it("reads times in every layout, a time with no offset in the operator's zone", () => {
    const t = at("2026-11-28T22:47:05+02:00");
    expect(readTime("2026-11-28T22:47:05+02:00", "iso")?.getTime()).toBe(t);
    expect(readTime("2026-11-28T20:47:05Z", "iso")?.getTime()).toBe(t);
    expect(readTime("2026-11-28 22:47:05", "iso")).toBeNull(); // ISO must say its offset
    expect(readTime("2026-11-28 22:47:05", "ymd", ZONE)?.getTime()).toBe(t);
    expect(readTime("28/11/2026 22:47:05", "dmy", ZONE)?.getTime()).toBe(t);
    expect(readTime("28-Nov-2026 22:47:05", "dmy", ZONE)?.getTime()).toBe(t);
    expect(readTime("11/28/2026 10:47:05 PM", "mdy", ZONE)?.getTime()).toBe(t);
    expect(readTime(String(t / 1000), "epoch_s")?.getTime()).toBe(t);
    expect(readTime(String(t), "epoch_ms")?.getTime()).toBe(t);
    expect(readTime("31/11/2026 10:00", "dmy", ZONE)).toBeNull(); // no 31 November
    expect(readTime("150000", "excel", ZONE)).toBeNull(); // an amount, not a day after 2100
    expect(readTime("46354.5", "excel", ZONE)?.getTime()).toBe(at("2026-11-28T12:00:00+02:00"));
  });

  it("guesses the layout, and says when day and month cannot be told apart", () => {
    expect(guessTimeLayout(["28/11/2026 10:00", "03/12/2026 09:00"], ZONE)).toMatchObject({ layout: "dmy", ambiguous: false });
    expect(guessTimeLayout(["11/28/2026 10:00", "12/03/2026 09:00"], ZONE)).toMatchObject({ layout: "mdy", ambiguous: false });
    expect(guessTimeLayout(["03/12/2026 09:00", "04/11/2026 09:00"], ZONE)).toMatchObject({ layout: "dmy", ambiguous: true });
    expect(guessTimeLayout(["2026-11-28T22:47:00+02:00"], ZONE)).toMatchObject({ layout: "iso", ambiguous: false });
    expect(guessTimeLayout(["Sportsbook", "Lotto"], ZONE)).toBeNull();
  });

  it("reads rand and cents in the ways they are written", () => {
    expect(readMoney("R 1 500,50", "rands")).toBe(150050);
    expect(readMoney("1,500.50", "rands")).toBe(150050);
    expect(readMoney("1.500,50", "rands")).toBe(150050);
    expect(readMoney("ZAR 25", "rands")).toBe(2500);
    expect(readMoney("(25.00)", "rands")).toBe(-2500);
    expect(readMoney("0,60", "rands")).toBe(60);
    expect(readMoney("15000", "cents")).toBe(15000);
    expect(readMoney("150.00", "cents")).toBeNull(); // cents are whole
    expect(readMoney("about R50", "rands")).toBeNull();
  });

  it("guesses rand or cents from the name, then the values", () => {
    expect(guessMoneyUnit("amount_cents", ["150"])).toEqual({ unit: "cents", ambiguous: false });
    expect(guessMoneyUnit("Amount (ZAR)", ["15000"])).toEqual({ unit: "rands", ambiguous: false });
    expect(guessMoneyUnit("Amount", ["150,00", "20,50"])).toEqual({ unit: "rands", ambiguous: false });
    expect(guessMoneyUnit("Amount", ["15000", "25000", "5000"])).toEqual({ unit: "cents", ambiguous: true });
    expect(guessMoneyUnit("Amount", ["150", "250", "50"])).toEqual({ unit: "rands", ambiguous: true });
  });

  it("reads yes and no in English and Afrikaans, and in the file's own words", () => {
    for (const yes of ["true", "Y", "Yes", "1", "Ja", "Opted in"]) expect(readBool(yes), yes).toBe(true);
    for (const no of ["false", "N", "No", "0", "Nee", "Opted out"]) expect(readBool(no), no).toBe(false);
    expect(readBool("Maybe")).toBeNull();
    expect(readBool("Maybe", { maybe: "false" })).toBe(false);
  });

  it("matches the operator's words, the longest phrase winning, and leaves a word it cannot place", () => {
    const products = Object.keys(VALUE_WORDS.product!);
    expect(matchWord("Virtual Racing", products, VALUE_WORDS.product!)).toBe("virtual_sports");
    expect(matchWord("Live Roulette", products, VALUE_WORDS.product!)).toBe("live_casino");
    expect(matchWord("Roulette", products, VALUE_WORDS.product!)).toBe("table_games");
    expect(matchWord("Horse Racing", products, VALUE_WORDS.product!)).toBe("horse_racing");
    expect(matchWord("slots", products, VALUE_WORDS.product!)).toBe("slots");
    expect(matchWord("Reversed by Player", ["paid", "cancelled_by_player", "rejected", "pending"], VALUE_WORDS.withdrawal_status!)).toBe("cancelled_by_player");
    expect(matchWord("PayShap", ["card", "instant_eft"], VALUE_WORDS.method!)).toBeNull();
    expect(valueLabel("method", "instant_eft")).toBe("Instant EFT");
    expect(valueLabel("product", "slots")).toBe("Slots");
  });

  it("matches the examples the ROADMAP promises, by name alone", () => {
    const products = Object.keys(VALUE_WORDS.product!);
    expect(matchWord("Casino - Slots", products, VALUE_WORDS.product!)).toBe("slots");
    expect(matchWord("Aviator", products, VALUE_WORDS.product!)).toBe("crash_instant");
    expect(matchWord("Sportsbook", products, VALUE_WORDS.product!)).toBe("sports");
    expect(matchWord("Declined - insufficient funds", ["success", "failed", "declined"], VALUE_WORDS.deposit_status!)).toBe("declined");
    expect(suggestMapping(["Txn Ref", "Punter", "Dt", "Amt", "Payment Method", "Result"], "deposits")).toEqual({
      deposit_id: "Txn Ref", player_code: "Punter", at: "Dt", amount_cents: "Amt", method: "Payment Method", status: "Result",
    });
    expect(suggestMapping(["Ticket", "Client ID", "Placed Dt", "Vertical", "League", "Turnover", "Winnings", "Resulted At", "Bonus Bet"], "bets")).toEqual({
      bet_id: "Ticket", player_code: "Client ID", placed_at: "Placed Dt", product: "Vertical", market_group: "League", stake_cents: "Turnover",
      payout_cents: "Winnings", settled_at: "Resulted At", funded_by_bonus: "Bonus Bet", game_id: null,
    });
  });

  it("matches names by meaning, glued words too", () => {
    expect(meaningOf("Customer No")).toEqual(["player", "id"]);
    expect(meaningOf("playerid")).toEqual(["player", "id"]);
    expect(meaningOf("Amount (ZAR)")).toEqual(["amount"]);
  });
});

describe("what a file's columns hold", () => {
  it("keeps the words of a column only when they repeat, and never takes an amount for a date", () => {
    const p = new Profiler(["Nick", "Product", "Amount", "Placed"]);
    const names = ["Thabo", "Lerato", "Sipho", "Ayanda", "Kagiso", "Naledi"];
    names.forEach((n, i) => p.row({ Nick: n, Product: i % 2 ? "Lotto" : "Sportsbook", Amount: String(45000 + i * 700), Placed: `0${i + 1}/11/2026 10:00` }));
    const profile = p.finish(ZONE);
    expect(profile.columns.Nick!.distinct).toBeNull();
    expect(profile.columns.Nick!.examples).toEqual([]);
    expect(profile.columns.Product!.distinct).toEqual(["Lotto", "Sportsbook"]);
    expect(profile.columns.Amount!.time).toBeNull();
    expect(profile.columns.Amount!.numberShare).toBe(1);
    expect(profile.columns.Placed!.time?.layout).toBe("dmy");
  });
});

describe("the sample in another platform's shape", () => {
  const lines = Object.fromEntries(SAMPLE_FILES.map((f) => [f, [HEADERS[f]]])) as Record<SampleFile, string[]>;
  const sink: Sink = {
    player: (r) => lines.players.push(LINE.players(r)),
    deposit: (r) => lines.deposits.push(LINE.deposits(r)),
    withdrawal: (r) => lines.withdrawals.push(LINE.withdrawals(r)),
    bet: (r) => lines.bets.push(LINE.bets(r)),
    game: (r) => lines.games.push(LINE.games(r)),
    session: (r) => lines.sessions.push(LINE.sessions(r)),
    bonus: (r) => lines.bonuses.push(LINE.bonuses(r)),
    limit: (r) => lines.limits.push(LINE.limits(r)),
    send: (r) => lines.sends.push(LINE.sends(r)),
  };
  generateBookmaker({ seed: 3, players: 120, weeks: 12, end: localDayOf(new Date("2026-11-29T12:00:00+02:00")) }, sink);

  const read = (text: string, delimiter: string) => parse(text, { columns: true, delimiter, skip_empty_lines: true, bom: true }) as Array<Record<string, string>>;
  const flat = (v: unknown) => (v instanceof Date ? v.getTime() : v);

  for (const file of SAMPLE_FILES) {
    it(`${file}: every column found, and every row reads to the same values`, () => {
      const text = reshape(file, lines[file].join("\n"));
      const delimiter = detectDelimiter(text.split("\n", 1)[0]!);
      expect(delimiter).toBe(";");
      const theirs = read(text, delimiter);
      const ours = read(`${lines[file].join("\n")}\n`, ",");
      expect(theirs.length).toBe(ours.length);

      const profiler = new Profiler(OPERATOR_HEADERS[file]);
      for (const row of theirs) profiler.row(row);
      const profile = profiler.finish(ZONE);
      const mapping = suggestMapping(OPERATOR_HEADERS[file], file, null, profile);
      const expected = Object.fromEntries(HEADERS[file].split(",").map((name, i) => [name, OPERATOR_HEADERS[file][i]]));
      for (const field of FIELDS[file]) expect(mapping[field.name] ?? null, field.name).toBe(expected[field.name] ?? null);

      const reading = suggestReading({ kind: file, mapping, profile, zone: ZONE, delimiter });
      const unknown = unmatchedWords(file, mapping, reading, profile);
      // PayShap is the one word Londa does not know. The admin says it is Instant EFT.
      expect(unknown).toEqual(file === "deposits" ? [{ field: "method", value: "PayShap" }] : []);
      if (file === "deposits") reading.values!.method = { ...reading.values!.method, [wordKey("PayShap")]: "instant_eft" };

      const standard: Mapping = Object.fromEntries(FIELDS[file].map((f) => [f.name, HEADERS[file].split(",").includes(f.name) ? f.name : null]));
      const differ: string[] = [];
      theirs.forEach((row, i) => {
        const a = validateRow(file, ours[i]!, standard, now);
        const b = validateRow(file, row, mapping, now, reading);
        if (a.ok !== b.ok) differ.push(`row ${i + 2}: ${b.ok ? "read" : b.reason}`);
        else if (a.ok && b.ok) {
          for (const [k, v] of Object.entries(a.row)) if (flat(v) !== flat(b.row[k])) differ.push(`row ${i + 2} ${k}: ${String(v)} became ${String(b.row[k])}`);
        }
      });
      expect(differ.slice(0, 5)).toEqual([]);
      expect(theirs.length).toBeGreaterThan(0);
    }, 60_000);
  }
});

describe("a reading from a form", () => {
  it("keeps only Londa's own layouts, units and values, and never the form's separator or zone", () => {
    const forged = {
      delimiter: "x", zone: "Mars/Olympus",
      time: { at: "dmy", amount_cents: "dmy", nonsense: "iso" },
      money: { amount_cents: "dollars" },
      values: { method: { PayShap: "instant_eft", Bitcoin: "crypto", Cash: "" }, status: { OK: "success" }, deposit_id: { a: "b" } },
    };
    expect(cleanReading("deposits", forged, ";", ZONE)).toEqual({
      delimiter: ";", zone: ZONE, time: { at: "dmy" }, money: {}, values: { method: { payshap: "instant_eft", cash: "" }, status: { ok: "success" } },
    });
    expect(cleanReading("deposits", null, ",", ZONE)).toEqual({ delimiter: ",", zone: ZONE, time: {}, money: {}, values: { method: {}, status: {} } });
  });

  it("a word chosen to be set aside sets its row aside with a reason", () => {
    const mapping: Mapping = { deposit_id: "id", player_code: "p", at: "t", amount_cents: "a", method: "m", status: "s" };
    const reading = cleanReading("deposits", { time: { at: "dmy" }, money: { amount_cents: "rands" }, values: { method: { Crypto: "" } } }, ";", ZONE);
    const row = { id: "D1", p: "P1", t: "28/11/2026 10:00", a: "150,00", m: "Crypto", s: "Approved" };
    expect(validateRow("deposits", row, mapping, now, reading)).toEqual({ ok: false, reason: 'Method "Crypto" was chosen to be set aside' });
    const known = validateRow("deposits", { ...row, m: "Ozow" }, mapping, now, reading);
    expect(known).toMatchObject({ ok: true, row: { method: "instant_eft", status: "success", amount_cents: 15000 } });
    const unknown = validateRow("deposits", { ...row, m: "PayShap" }, mapping, now, reading);
    expect(unknown).toMatchObject({ ok: false, unknown: { field: "method", value: "PayShap" } });
  });
});

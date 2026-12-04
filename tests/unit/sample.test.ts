import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { HEADERS, LINE } from "@/lib/sample/csv";
import { generateBookmaker, type GenOptions } from "@/lib/sample/generate";
import type { BetRow, BonusRow, DepositRow, GameRow, LimitRow, PlayerRow, SessionRow, Sink, WithdrawalRow } from "@/lib/sample/ledger";
import { atLocal } from "@/lib/sample/ledger";
import { PLANTED_COUNT } from "@/lib/sample/planted";
import type { SendRow } from "@/lib/sample/sends";
import { FIELDS, type FileKind, type Mapping } from "@/lib/import/kinds";
import { validateRow } from "@/lib/import/validate";
import { localDayOf } from "@/lib/week";

const END = localDayOf(new Date("2026-11-29T12:00:00+02:00")); // a Sunday
const OPTS: GenOptions = { seed: 7, players: 400, weeks: 16, end: END };

function collect(o: GenOptions) {
  const got = {
    players: [] as PlayerRow[], deposits: [] as DepositRow[], withdrawals: [] as WithdrawalRow[],
    bets: [] as BetRow[], bonuses: [] as BonusRow[], limits: [] as LimitRow[], sends: [] as SendRow[],
    games: [] as GameRow[], sessions: [] as SessionRow[],
  };
  const sink: Sink = {
    player: (r) => got.players.push(r), deposit: (r) => got.deposits.push(r), withdrawal: (r) => got.withdrawals.push(r),
    bet: (r) => got.bets.push(r), game: (r) => got.games.push(r), session: (r) => got.sessions.push(r), bonus: (r) => got.bonuses.push(r), limit: (r) => got.limits.push(r), send: (r) => got.sends.push(r),
  };
  return { got, manifest: generateBookmaker(o, sink) };
}

describe("the sample bookmaker", () => {
  const a = collect(OPTS);

  it("is the same bookmaker for the same seed, and a different one for another", () => {
    const b = collect(OPTS);
    expect(b.got).toEqual(a.got);
    expect(b.manifest).toEqual(a.manifest);
    const c = collect({ ...OPTS, seed: 8 });
    expect(c.got.deposits).not.toEqual(a.got.deposits);
  });

  it("makes the number of players asked for, each with one code", () => {
    expect(a.got.players).toHaveLength(400);
    expect(new Set(a.got.players.map((p) => p.player_code)).size).toBe(400);
  });

  it("gives every row its own id", () => {
    expect(new Set(a.got.deposits.map((r) => r.deposit_id)).size).toBe(a.got.deposits.length);
    expect(new Set(a.got.bets.map((r) => r.bet_id)).size).toBe(a.got.bets.length);
    expect(new Set(a.got.withdrawals.map((r) => r.withdrawal_id)).size).toBe(a.got.withdrawals.length);
    expect(new Set(a.got.sessions.map((r) => r.session_id)).size).toBe(a.got.sessions.length);
    expect(new Set(a.got.games.map((r) => r.game_id)).size).toBe(a.got.games.length);
  });

  it("writes nothing after the last day of data, and nobody stakes money they do not have", () => {
    const cutoff = atLocal(END, 23, 59) + 59_000;
    for (const r of a.got.deposits) expect(r.at).toBeLessThanOrEqual(cutoff);
    for (const r of a.got.bets) {
      expect(r.placed_at).toBeLessThanOrEqual(cutoff);
      expect(r.stake_cents).toBeGreaterThan(0);
    }
    for (const r of a.got.withdrawals) expect(r.amount_cents).toBeGreaterThan(0);
  });

  it("lists every planted player in the manifest, and each is in the players file", () => {
    expect(a.manifest.planted).toHaveLength(PLANTED_COUNT);
    const codes = new Set(a.got.players.map((p) => p.player_code));
    for (const planted of a.manifest.planted) expect(codes.has(planted.code), planted.pattern).toBe(true);
    expect(a.manifest.note).toBe("Sample data. These players are not real.");
  });

  it("plants a player for every signal that is switched on", () => {
    const keep = new Set(a.manifest.planted.flatMap((p) => p.expect.keep));
    const protect = new Set(a.manifest.planted.flatMap((p) => p.expect.protect));
    expect([...keep].sort()).toEqual(["K1", "K2", "K3", "K4", "K5", "K6", "K7"]);
    // P10 is off, so it has no planted player. Every signal of Phase 10A has one.
    expect([...protect].sort()).toEqual(["P1", "P11", "P12", "P13", "P14", "P15", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9"]);
  });

  it("plants the patterns as described", () => {
    const by = (pattern: string) => {
      const p = a.manifest.planted.find((x) => x.pattern === pattern);
      if (!p) throw new Error(pattern);
      return p.code;
    };
    const deposits = (code: string) => a.got.deposits.filter((d) => d.player_code === code);
    const lastBetDay = (code: string) => Math.max(...a.got.bets.filter((b) => b.player_code === code).map((b) => localDayOf(new Date(b.placed_at))));

    expect(END - lastBetDay(by("keep_rhythm_break"))).toBe(16);
    expect(deposits(by("keep_new_stalled"))).toHaveLength(1);

    const burstDay = deposits(by("protect_burst_after_losses")).filter((d) => localDayOf(new Date(d.at)) === END - 1);
    expect(burstDay).toHaveLength(6);

    // Weekly deposit totals for the last four weeks: R 400, R 650, R 1 100, R 1 800.
    const weekly = [3, 2, 1, 0].map((back) =>
      deposits(by("protect_deposits_climbing"))
        .filter((d) => Math.floor((END - localDayOf(new Date(d.at))) / 7) === back)
        .reduce((sum, d) => sum + d.amount_cents, 0) / 100,
    );
    expect(weekly).toEqual([400, 650, 1100, 1800]);

    const cancelled = a.got.withdrawals.filter((w) => w.player_code === by("protect_withdrawal_reversed") && w.status === "cancelled_by_player");
    expect(cancelled).toHaveLength(2);

    const failed = deposits(by("keep_failed_deposits")).filter((d) => d.status === "failed");
    expect(failed).toHaveLength(2);

    const noConsent = a.got.players.find((p) => p.player_code === by("keep_no_consent"));
    expect(noConsent?.marketing_opt_in).toBe(false);

    const late = a.got.players.find((p) => p.player_code === by("exclusion_applied_late"));
    expect(localDayOf(new Date(late!.exclusion_applied_at!)) - localDayOf(new Date(late!.exclusion_requested_at!))).toBe(1);

    expect(END - lastBetDay(by("steady_regular"))).toBe(1);
    expect(a.got.limits.filter((l) => l.player_code === by("protect_limit_raised"))).toHaveLength(2);
  });

  it("writes files that the importer accepts without setting one row aside", () => {
    const now = new Date("2026-12-03T08:00:00+02:00");
    const check = <T,>(kind: FileKind & keyof typeof HEADERS, rows: T[], line: (r: T) => string) => {
      const headers = HEADERS[kind].split(",");
      const mapping: Mapping = Object.fromEntries(FIELDS[kind].map((f) => [f.name, f.name]));
      for (const row of rows) {
        const cells = (parse(line(row)) as string[][])[0]!;
        const record = Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ""]));
        const result = validateRow(kind, record, mapping, now);
        if (!result.ok) throw new Error(`${kind}: ${result.reason}: ${line(row)}`);
      }
    };
    check("players", a.got.players, LINE.players);
    check("deposits", a.got.deposits, LINE.deposits);
    check("withdrawals", a.got.withdrawals, LINE.withdrawals);
    check("bets", a.got.bets, LINE.bets);
    check("games", a.got.games, LINE.games);
    check("sessions", a.got.sessions, LINE.sessions);
    check("bonuses", a.got.bonuses, LINE.bonuses);
    check("limits", a.got.limits, LINE.limits);
    check("sends", a.got.sends, LINE.sends);
  });

  it("sends campaigns only to players who opted in first, and plants the messages the check must judge", () => {
    const byCode = new Map(a.got.players.map((p) => [p.player_code, p]));
    const planted = new Set(a.manifest.sends.map((s) => s.sendId));
    const campaigns = a.got.sends.filter((s) => !planted.has(s.send_id));
    expect(campaigns.length).toBeGreaterThan(50);
    for (const s of campaigns) {
      const p = byCode.get(s.player_code)!;
      expect(p.marketing_opt_in && p.opt_in_at! <= s.sent_at && !p.self_excluded && p.break_until === null).toBe(true);
      expect(s.player_code < "P-90000").toBe(true);
    }
    // Five breaches, one of each kind at least, and three controls that look close but are allowed.
    const kinds = a.manifest.sends.map((s) => s.expect);
    expect(kinds.filter((k) => k !== null)).toHaveLength(5);
    expect(new Set(kinds)).toEqual(new Set(["locked", "self_excluded", "no_consent", null]));
    for (const s of a.manifest.sends) expect(a.got.sends.find((r) => r.send_id === s.sendId)?.player_code).toBe(s.code);
    // A campaign name with a comma is quoted, so the line still has six cells.
    const comma = campaigns.find((s) => s.campaign.includes(","))!;
    expect((parse(LINE.sends(comma)) as string[][])[0]).toHaveLength(6);
  });

  it("refuses an end day that is not a Sunday", () => {
    expect(() => collect({ ...OPTS, end: END - 1 })).toThrow(/Sunday/);
  });
});

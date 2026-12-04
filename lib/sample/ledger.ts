// One generated player's activity, written row by row in the format of ROADMAP.md Appendix A.

import type { SendRow } from "@/lib/sample/sends";
import type { LocalDay } from "@/lib/week";

const DAY_MS = 86_400_000;
const OFFSET_MS = 2 * 60 * 60 * 1000;

/** An instant, as milliseconds since 1970. */
export type Ms = number;

export function atLocal(day: LocalDay, hour: number, minute = 0): Ms {
  return day * DAY_MS - OFFSET_MS + (hour * 60 + minute) * 60_000;
}

/** ISO 8601 with the South African offset, as an operator's export would carry it. */
export function iso(ms: Ms): string {
  const d = new Date(ms + OFFSET_MS);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}+02:00`;
}

export type DepositMethod = "card" | "instant_eft" | "voucher" | "bank_transfer" | "wallet" | "branch_cash" | "other";
export type DepositStatus = "success" | "failed" | "declined";
export type WithdrawalStatus = "paid" | "cancelled_by_player" | "rejected" | "pending";
export type Product = "sports" | "lucky_numbers" | "other";
export type LimitKind = "deposit_daily" | "deposit_monthly" | "stake" | "session";

export interface PlayerRow {
  player_code: string;
  registered_at: Ms;
  status: "active" | "closed" | "suspended";
  marketing_opt_in: boolean;
  opt_in_channel: "sms" | "whatsapp" | "email" | "app" | "none";
  opt_in_at: Ms | null;
  self_excluded: boolean;
  exclusion_requested_at: Ms | null;
  exclusion_applied_at: Ms | null;
  exclusion_ends_at: Ms | null;
  break_until: Ms | null;
  deposit_limit_daily_cents: number | null;
  deposit_limit_monthly_cents: number | null;
}

export interface DepositRow { deposit_id: string; player_code: string; at: Ms; amount_cents: number; method: DepositMethod; status: DepositStatus }
export interface WithdrawalRow { withdrawal_id: string; player_code: string; requested_at: Ms; amount_cents: number; status: WithdrawalStatus; completed_at: Ms | null }
export interface BetRow { bet_id: string; player_code: string; placed_at: Ms; product: Product; market_group: string; stake_cents: number; payout_cents: number; settled_at: Ms | null; funded_by_bonus: boolean }
export interface BonusRow { bonus_id: string; player_code: string; granted_at: Ms; kind: string; amount_cents: number; wagering_met_at: Ms | null }
export interface LimitRow { player_code: string; at: Ms; kind: LimitKind; old_value: number | null; new_value: number | null }

/** Where generated rows go: files on disk, or arrays in a test. */
export interface Sink {
  player(row: PlayerRow): void;
  deposit(row: DepositRow): void;
  withdrawal(row: WithdrawalRow): void;
  bet(row: BetRow): void;
  bonus(row: BonusRow): void;
  limit(row: LimitRow): void;
  send(row: SendRow): void;
}

/**
 * Writes one player's rows and keeps their running balance, so a generated history is coherent:
 * nobody stakes money they do not have.
 */
export class Ledger {
  balance = 0;
  private n = { d: 0, w: 0, b: 0, x: 0 };

  constructor(
    readonly code: string,
    private readonly sink: Sink,
    /** Nothing is written after this instant: it is the end of the export. */
    private readonly cutoff: Ms,
  ) {}

  private id(prefix: string, n: number): string {
    return `${prefix}-${this.code.slice(2)}-${String(n).padStart(5, "0")}`;
  }

  deposit(at: Ms, amountCents: number, method: DepositMethod, status: DepositStatus = "success"): void {
    if (at > this.cutoff) return;
    this.sink.deposit({ deposit_id: this.id("D", ++this.n.d), player_code: this.code, at, amount_cents: amountCents, method, status });
    if (status === "success") this.balance += amountCents;
  }

  bet(at: Ms, product: Product, market: string, stakeCents: number, payoutCents: number, opts: { settleAfterMin?: number; bonus?: boolean } = {}): void {
    if (at > this.cutoff) return;
    const settled = at + (opts.settleAfterMin ?? 120) * 60_000;
    const known = settled <= this.cutoff;
    this.sink.bet({
      bet_id: this.id("B", ++this.n.b),
      player_code: this.code,
      placed_at: at,
      product,
      market_group: market,
      stake_cents: stakeCents,
      payout_cents: known ? payoutCents : 0,
      settled_at: known ? settled : null,
      funded_by_bonus: opts.bonus ?? false,
    });
    this.balance += (known ? payoutCents : 0) - stakeCents;
  }

  withdraw(at: Ms, amountCents: number, status: Exclude<WithdrawalStatus, "pending">, completedAt: Ms): void {
    if (at > this.cutoff) return;
    const done = completedAt <= this.cutoff;
    this.sink.withdrawal({
      withdrawal_id: this.id("W", ++this.n.w),
      player_code: this.code,
      requested_at: at,
      amount_cents: amountCents,
      status: done ? status : "pending",
      completed_at: done ? completedAt : null,
    });
    // Money leaves the balance when it is paid or still pending. A cancelled or rejected
    // request puts it back.
    if (!done || status === "paid") this.balance -= amountCents;
  }

  bonus(at: Ms, kind: string, amountCents: number, wageringMetAt: Ms | null): void {
    if (at > this.cutoff) return;
    const met = wageringMetAt !== null && wageringMetAt <= this.cutoff ? wageringMetAt : null;
    this.sink.bonus({ bonus_id: this.id("X", ++this.n.x), player_code: this.code, granted_at: at, kind, amount_cents: amountCents, wagering_met_at: met });
    this.balance += amountCents;
  }

  limit(at: Ms, kind: LimitKind, oldValue: number | null, newValue: number | null): void {
    if (at > this.cutoff) return;
    this.sink.limit({ player_code: this.code, at, kind, old_value: oldValue, new_value: newValue });
  }
}

export function basePlayer(code: string, registeredAt: Ms): PlayerRow {
  return {
    player_code: code,
    registered_at: registeredAt,
    status: "active",
    marketing_opt_in: true,
    opt_in_channel: "sms",
    opt_in_at: registeredAt + 5 * 60_000,
    self_excluded: false,
    exclusion_requested_at: null,
    exclusion_applied_at: null,
    exclusion_ends_at: null,
    break_until: null,
    deposit_limit_daily_cents: null,
    deposit_limit_monthly_cents: null,
  };
}

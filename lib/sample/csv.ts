// Turns generated rows into the lines of Appendix A. Shared by the file writer and the tests.

import type { SendRow } from "@/lib/sample/sends";
import { iso, type BetRow, type BonusRow, type DepositRow, type GameRow, type LimitRow, type Ms, type PlayerRow, type SessionRow, type WithdrawalRow } from "@/lib/sample/ledger";

const t = (ms: Ms | null) => (ms === null ? "" : iso(ms));
const n = (v: number | null) => (v === null ? "" : String(v));

export const HEADERS = {
  players:
    "player_code,registered_at,status,marketing_opt_in,opt_in_channel,opt_in_at,self_excluded,exclusion_requested_at,exclusion_applied_at,exclusion_ends_at,break_until,deposit_limit_daily_cents,deposit_limit_monthly_cents",
  deposits: "deposit_id,player_code,at,amount_cents,method,status",
  withdrawals: "withdrawal_id,player_code,requested_at,amount_cents,status,completed_at",
  bets: "bet_id,player_code,placed_at,product,market_group,stake_cents,payout_cents,settled_at,funded_by_bonus,game_id",
  games: "game_id,game_name,product,provider",
  sessions: "session_id,player_code,game_id,started_at,ended_at,rounds,staked_cents,won_cents,bonus_staked_cents,max_stake_cents",
  bonuses: "bonus_id,player_code,granted_at,kind,amount_cents,wagering_met_at",
  limits: "player_code,at,kind,old_value,new_value",
  sends: "send_id,player_code,sent_at,channel,campaign,purpose",
} as const;

export type SampleFile = keyof typeof HEADERS;
export const SAMPLE_FILES = Object.keys(HEADERS) as SampleFile[];

export const LINE = {
  players: (r: PlayerRow) =>
    [
      r.player_code, t(r.registered_at), r.status, r.marketing_opt_in, r.opt_in_channel, t(r.opt_in_at), r.self_excluded,
      t(r.exclusion_requested_at), t(r.exclusion_applied_at), t(r.exclusion_ends_at), t(r.break_until),
      n(r.deposit_limit_daily_cents), n(r.deposit_limit_monthly_cents),
    ].join(","),
  deposits: (r: DepositRow) => [r.deposit_id, r.player_code, t(r.at), r.amount_cents, r.method, r.status].join(","),
  withdrawals: (r: WithdrawalRow) =>
    [r.withdrawal_id, r.player_code, t(r.requested_at), r.amount_cents, r.status, t(r.completed_at)].join(","),
  bets: (r: BetRow) =>
    [r.bet_id, r.player_code, t(r.placed_at), r.product, r.market_group, r.stake_cents, r.payout_cents, t(r.settled_at), r.funded_by_bonus, r.game_id ?? ""].join(","),
  games: (r: GameRow) => [r.game_id, r.game_name, r.product, r.provider].join(","),
  sessions: (r: SessionRow) =>
    [r.session_id, r.player_code, r.game_id, t(r.started_at), t(r.ended_at), r.rounds, r.staked_cents, r.won_cents, r.bonus_staked_cents, n(r.max_stake_cents)].join(","),
  bonuses: (r: BonusRow) => [r.bonus_id, r.player_code, t(r.granted_at), r.kind, r.amount_cents, t(r.wagering_met_at)].join(","),
  limits: (r: LimitRow) => [r.player_code, t(r.at), r.kind, n(r.old_value), n(r.new_value)].join(","),
  sends: (r: SendRow) => [r.send_id, r.player_code, t(r.sent_at), r.channel, r.campaign.includes(",") ? `"${r.campaign}"` : r.campaign, r.purpose ?? ""].join(","),
};

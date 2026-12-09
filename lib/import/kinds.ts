// The files an operator exports (ROADMAP.md Appendix A): their fields, the names a column might
// go by, and the table each lands in. Six describe the players. The seventh, the messages the
// operator's own tool sent, is read only to check them against who was held back (Phase 9). The
// game list and the game sessions say what a player plays, casino games included (Phase 10A).
// The game list comes before the sessions, so a session's game is known when it lands.

import { PRODUCTS } from "@/lib/engine/products";

export const FILE_KINDS = ["players", "deposits", "withdrawals", "games", "bets", "sessions", "bonuses", "limits", "sends"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export const KIND_LABEL: Record<FileKind, string> = {
  players: "Players",
  deposits: "Deposits",
  withdrawals: "Withdrawals",
  bets: "Bets",
  games: "Game list",
  sessions: "Game sessions",
  bonuses: "Bonuses",
  limits: "Limit changes",
  sends: "Messages sent",
};

/** What each file switches on, for the import screen. Every file but players is optional. */
export const KIND_PURPOSE: Record<FileKind, { needed: boolean; text: string }> = {
  players: { needed: true, text: "Every player code, with self-exclusions and cooling-off breaks. The lock reads it before anything else." },
  deposits: { needed: false, text: "Deposits, declined ones included. Switches on the deposit signals: climbing, bursts, failed deposits and after losses." },
  withdrawals: { needed: false, text: "Withdrawal requests and reversals. Switches on Withdrawal reversed and Win and gone." },
  games: {
    needed: false,
    text: "Your game list: each game's ID, name and product. A bet or session that names a game is put under the right product, so slots, live casino, table games and crash games are each known for what they are.",
  },
  bets: { needed: false, text: "Every bet, with its product. Losses, stakes, night play and the habits the Keep list reads." },
  sessions: {
    needed: false,
    text: "Each sitting at a casino game: start, end, rounds, staked and won. Switches on Long sittings, Chasing losses, Fast play and Time climbing, the play clock and the cost of an hour on each player's page.",
  },
  bonuses: { needed: false, text: "Bonuses granted and when wagering was met. Switches on Bonus and gone." },
  limits: { needed: false, text: "Deposit limit changes. Switches on Limit raised." },
  sends: { needed: false, text: "Messages your own sending tool sent. Checked against who was held back; it changes no list." },
};

export function isFileKind(value: unknown): value is FileKind {
  return typeof value === "string" && (FILE_KINDS as readonly string[]).includes(value);
}

export type FieldType = "text" | "time" | "cents" | "bool" | "enum" | "count";

export interface FieldSpec {
  name: string;
  label: string;
  type: FieldType;
  required: boolean;
  /** For an enum: the values allowed. */
  values?: readonly string[];
  /** Other column names this field is known by in operators' exports. */
  aka?: readonly string[];
  /** For cents: whether zero is allowed. Amounts moved must be above zero. */
  allowZero?: boolean;
}

const f = (name: string, label: string, type: FieldType, required: boolean, extra: Partial<FieldSpec> = {}): FieldSpec => ({
  name, label, type, required, ...extra,
});

const PLAYER = f("player_code", "Player code", "text", true, { aka: ["player", "player_id", "account", "account_code", "customer_code"] });

export const FIELDS: Record<FileKind, readonly FieldSpec[]> = {
  players: [
    PLAYER,
    f("registered_at", "Registered", "time", true, { aka: ["registered", "registration_date", "created_at", "signup_at"] }),
    f("status", "Status", "enum", true, { values: ["active", "closed", "suspended"], aka: ["account_status"] }),
    f("marketing_opt_in", "Marketing opt-in", "bool", true, { aka: ["opt_in", "marketing_consent", "consent"] }),
    f("opt_in_channel", "Opt-in channel", "enum", true, { values: ["sms", "whatsapp", "email", "app", "none"], aka: ["consent_channel"] }),
    f("opt_in_at", "Opted in", "time", false, { aka: ["consent_at", "opt_in_date"] }),
    f("self_excluded", "Self-excluded", "bool", true, { aka: ["excluded", "self_exclusion"] }),
    f("exclusion_requested_at", "Exclusion requested", "time", false),
    f("exclusion_applied_at", "Exclusion applied", "time", false),
    f("exclusion_ends_at", "Exclusion ends", "time", false),
    f("break_until", "On a break until", "time", false, { aka: ["cooling_off_until", "timeout_until"] }),
    f("deposit_limit_daily_cents", "Daily deposit limit", "cents", false, { aka: ["daily_limit_cents"] }),
    f("deposit_limit_monthly_cents", "Monthly deposit limit", "cents", false, { aka: ["monthly_limit_cents"] }),
  ],
  deposits: [
    f("deposit_id", "Deposit id", "text", true, { aka: ["id", "transaction_id", "txn_id", "reference"] }),
    PLAYER,
    f("at", "When", "time", true, { aka: ["deposited_at", "created_at", "timestamp", "date"] }),
    f("amount_cents", "Amount", "cents", true, { aka: ["amount"] }),
    f("method", "Method", "enum", true, {
      values: ["card", "instant_eft", "voucher", "bank_transfer", "wallet", "branch_cash", "other"],
      aka: ["payment_method", "channel"],
    }),
    f("status", "Status", "enum", true, { values: ["success", "failed", "declined"], aka: ["result", "state"] }),
  ],
  withdrawals: [
    f("withdrawal_id", "Withdrawal id", "text", true, { aka: ["id", "transaction_id", "txn_id", "reference"] }),
    PLAYER,
    f("requested_at", "Requested", "time", true, { aka: ["created_at", "timestamp", "date"] }),
    f("amount_cents", "Amount", "cents", true, { aka: ["amount"] }),
    f("status", "Status", "enum", true, { values: ["paid", "cancelled_by_player", "rejected", "pending"], aka: ["result", "state"] }),
    f("completed_at", "Completed", "time", false, { aka: ["processed_at", "paid_at"] }),
  ],
  bets: [
    f("bet_id", "Bet id", "text", true, { aka: ["id", "ticket_id", "slip_id", "reference"] }),
    PLAYER,
    f("placed_at", "Placed", "time", true, { aka: ["created_at", "timestamp", "date"] }),
    f("product", "Product", "enum", true, { values: PRODUCTS, aka: ["vertical", "category"] }),
    f("market_group", "League, race, draw or game", "text", true, { aka: ["league", "draw", "competition", "market", "meeting", "game"] }),
    f("stake_cents", "Stake", "cents", true, { aka: ["stake"] }),
    f("payout_cents", "Payout", "cents", true, { aka: ["payout", "winnings", "return_cents"], allowZero: true }),
    f("settled_at", "Settled", "time", false, { aka: ["resulted_at"] }),
    f("funded_by_bonus", "Funded by bonus", "bool", true, { aka: ["bonus_bet", "is_bonus"] }),
    f("game_id", "Game id", "text", false, { aka: ["game_code"] }),
  ],
  // The operator's list of games. The column is game_name, not name: a column called "name" is
  // refused by the personal-detail guard, which is right to be strict.
  games: [
    f("game_id", "Game id", "text", true, { aka: ["id", "game_code", "code"] }),
    f("game_name", "Game name", "text", true, { aka: ["title", "game_title"] }),
    f("product", "Product", "enum", true, { values: PRODUCTS, aka: ["category", "vertical", "type", "game_type"] }),
    f("provider", "Provider", "text", false, { aka: ["studio", "supplier", "vendor"] }),
  ],
  // One row per player per game session. Hundreds of spins an hour stay one row.
  sessions: [
    f("session_id", "Session id", "text", true, { aka: ["id", "game_session_id", "reference"] }),
    PLAYER,
    f("game_id", "Game id", "text", true, { aka: ["game", "game_code"] }),
    f("started_at", "Started", "time", true, { aka: ["start", "start_time", "opened_at", "timestamp"] }),
    f("ended_at", "Ended", "time", true, { aka: ["end", "end_time", "closed_at"] }),
    f("rounds", "Rounds", "count", true, { aka: ["spins", "hands", "round_count", "bets"] }),
    f("staked_cents", "Staked", "cents", true, { aka: ["stake_cents", "wagered_cents", "turnover_cents"], allowZero: true }),
    f("won_cents", "Won", "cents", true, { aka: ["win_cents", "payout_cents", "winnings_cents"], allowZero: true }),
    f("bonus_staked_cents", "Staked from a bonus", "cents", false, { aka: ["bonus_cents", "free_spins_cents"], allowZero: true }),
    f("max_stake_cents", "Largest stake", "cents", false, { aka: ["max_bet_cents", "highest_stake_cents"], allowZero: true }),
    f("product", "Product", "enum", false, { values: PRODUCTS, aka: ["category", "vertical"] }),
  ],
  bonuses: [
    f("bonus_id", "Bonus id", "text", true, { aka: ["id", "reference"] }),
    PLAYER,
    f("granted_at", "Granted", "time", true, { aka: ["created_at", "timestamp", "date"] }),
    f("kind", "Kind", "text", true, { aka: ["type", "bonus_type"] }),
    f("amount_cents", "Amount", "cents", true, { aka: ["amount"] }),
    f("wagering_met_at", "Wagering met", "time", false, { aka: ["completed_at"] }),
  ],
  limits: [
    PLAYER,
    f("at", "When", "time", true, { aka: ["changed_at", "created_at", "timestamp", "date"] }),
    f("kind", "Kind", "enum", true, { values: ["deposit_daily", "deposit_monthly", "stake", "session"], aka: ["limit_type", "type"] }),
    f("old_value", "Old value", "cents", false, { aka: ["previous_value", "from"], allowZero: true }),
    f("new_value", "New value", "cents", false, { aka: ["value", "to"], allowZero: true }),
  ],
  sends: [
    f("send_id", "Message id", "text", true, { aka: ["message_id", "id", "reference"] }),
    PLAYER,
    f("sent_at", "Sent", "time", true, { aka: ["sent", "delivered_at", "timestamp", "date"] }),
    f("channel", "Channel", "enum", true, { values: ["sms", "whatsapp", "email", "app", "push", "other"], aka: ["medium"] }),
    f("campaign", "Campaign", "text", true, { aka: ["campaign_name", "journey"] }),
    f("purpose", "Purpose", "enum", false, { values: ["marketing", "service"], aka: ["message_type", "type", "category"] }),
  ],
};

/** The field whose time says what period a file covers. The players file is a snapshot and has none. */
export const EVENT_TIME: Record<FileKind, string | null> = {
  players: null,
  deposits: "at",
  withdrawals: "requested_at",
  bets: "placed_at",
  games: null,
  sessions: "started_at",
  bonuses: "granted_at",
  limits: "at",
  sends: "sent_at",
};

/** Londa field name to the file's own column name. Null means the file has no such column. */
export type Mapping = Record<string, string | null>;

/** The select's value for "this file has no such column". */
export const NO_COLUMN = "__none__";

export const IMPORT_STEPS = ["Upload", "Match columns", "Check", "Commit"] as const;

/** Said where a file would be uploaded, in the sample-data demo on a host that keeps no files. */
export const HOSTED_DEMO_NO_FILES =
  "This online demo does not take files: the sample bookmaker's files are already imported, and Imports shows each one. Uploading is shown in a live demo.";

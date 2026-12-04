// The files an operator exports (ROADMAP.md Appendix A): their fields, the names a column might
// go by, and the table each lands in. Six describe the players. The seventh, the messages the
// operator's own tool sent, is read only to check them against who was held back (Phase 9).

export const FILE_KINDS = ["players", "deposits", "withdrawals", "bets", "bonuses", "limits", "sends"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export const KIND_LABEL: Record<FileKind, string> = {
  players: "Players",
  deposits: "Deposits",
  withdrawals: "Withdrawals",
  bets: "Bets",
  bonuses: "Bonuses",
  limits: "Limit changes",
  sends: "Messages sent",
};

export function isFileKind(value: unknown): value is FileKind {
  return typeof value === "string" && (FILE_KINDS as readonly string[]).includes(value);
}

export type FieldType = "text" | "time" | "cents" | "bool" | "enum";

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
    f("amount_cents", "Amount (cents)", "cents", true, { aka: ["amount"] }),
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
    f("amount_cents", "Amount (cents)", "cents", true, { aka: ["amount"] }),
    f("status", "Status", "enum", true, { values: ["paid", "cancelled_by_player", "rejected", "pending"], aka: ["result", "state"] }),
    f("completed_at", "Completed", "time", false, { aka: ["processed_at", "paid_at"] }),
  ],
  bets: [
    f("bet_id", "Bet id", "text", true, { aka: ["id", "ticket_id", "slip_id", "reference"] }),
    PLAYER,
    f("placed_at", "Placed", "time", true, { aka: ["created_at", "timestamp", "date"] }),
    f("product", "Product", "enum", true, { values: ["sports", "lucky_numbers", "other"], aka: ["vertical", "category"] }),
    f("market_group", "League or draw", "text", true, { aka: ["league", "draw", "competition", "market"] }),
    f("stake_cents", "Stake (cents)", "cents", true, { aka: ["stake"] }),
    f("payout_cents", "Payout (cents)", "cents", true, { aka: ["payout", "winnings", "return_cents"], allowZero: true }),
    f("settled_at", "Settled", "time", false, { aka: ["resulted_at"] }),
    f("funded_by_bonus", "Funded by bonus", "bool", true, { aka: ["bonus_bet", "is_bonus"] }),
  ],
  bonuses: [
    f("bonus_id", "Bonus id", "text", true, { aka: ["id", "reference"] }),
    PLAYER,
    f("granted_at", "Granted", "time", true, { aka: ["created_at", "timestamp", "date"] }),
    f("kind", "Kind", "text", true, { aka: ["type", "bonus_type"] }),
    f("amount_cents", "Amount (cents)", "cents", true, { aka: ["amount"] }),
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
  bonuses: "granted_at",
  limits: "at",
  sends: "sent_at",
};

/** Londa field name to the file's own column name. Null means the file has no such column. */
export type Mapping = Record<string, string | null>;

/** The select's value for "this file has no such column". */
export const NO_COLUMN = "__none__";

export const IMPORT_STEPS = ["Upload", "Match columns", "Check", "Commit"] as const;

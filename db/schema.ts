// Every operator-scoped table carries org_id from the first migration (Rule 10).
// No column defaults to now(): timestamps come from the one clock (lib/clock.ts).

import { sql } from "drizzle-orm";
import { bigint, bigserial, boolean, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const at = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/** Operators. Platform-level: this is the table org_id points at. */
export const orgs = pgTable("orgs", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  /** "operator", or "platform" for Londa's own side: the platform owner's home, and where platform actions are audited. */
  kind: text("kind").notNull().default("operator"),
  /** ISO 3166 country, the IANA time zone and the ISO 4217 currency the operator works in. South Africa only so far. */
  country: text("country").notNull().default("ZA"),
  timezone: text("timezone").notNull().default("Africa/Johannesburg"),
  currency: text("currency").notNull().default("ZAR"),
  province: text("province"),
  licensingBoard: text("licensing_board"),
  licenceNumber: text("licence_number"),
  /** "pending" until the platform owner records the licence check (Rule 14), then "active", or "suspended". */
  status: text("status").notNull().default("active"),
  licenceCheckedAt: at("licence_checked_at"),
  licenceCheckedBy: text("licence_checked_by"),
  licenceCheckNote: text("licence_check_note"),
  suspendedAt: at("suspended_at"),
  suspendedReason: text("suspended_reason"),
  /** True for a generated operator. Its screens always carry the sample ribbon. */
  isSample: boolean("is_sample").notNull().default(false),
  /** Plain-language filters in the list builder. Off unless an operator admin switches it on, and only works with a key in the environment. */
  aiFiltersOn: boolean("ai_filters_on").notNull().default(false),
  /**
   * The products a promotion may be for (Phase 10A.6): which are on, and which casino products the
   * platform owner granted. Read through lib/guard/promoted.ts readPromo, never directly.
   */
  promoProducts: jsonb("promo_products").$type<{ on: string[]; granted: string[] }>().notNull().default(sql`'{"on":["sports","horse_racing","lucky_numbers"],"granted":[]}'::jsonb`),
  /**
   * How long raw rows are kept, in months, as agreed with the operator in its data processing
   * agreement (Phase 12). Null until the platform owner records it: nothing is pruned before then.
   */
  retentionMonths: integer("retention_months"),
  retentionNote: text("retention_note"),
  retentionSetAt: at("retention_set_at"),
  retentionSetBy: text("retention_set_by"),
  /** Raw rows before this day have been pruned. The player model never rebuilds a day before it. */
  prunedBefore: date("pruned_before"),
  /** Set when the operator left and its data was deleted (status "closed"). */
  closedAt: at("closed_at"),
  closedBy: text("closed_by"),
  /**
   * What "kept" means for this operator (Phase 13): a Keep player counts as kept when they bet
   * again within this many days of the week's Monday. Agreed with the operator, set by the platform owner.
   */
  keptDays: integer("kept_days").notNull().default(14),
  keptAgreedAt: at("kept_agreed_at"),
  keptAgreedBy: text("kept_agreed_by"),
  keptNote: text("kept_note"),
  /** The betting platform the operator's files are exported from, as its admin named it. A mapping template goes by this name. */
  sourcePlatform: text("source_platform"),
  sourceNamedAt: at("source_named_at"),
  sourceNamedBy: text("source_named_by"),
  /** The operator's admin confirmed, on its own columns, that its files hold no personal contact detail. */
  noContactConfirmedAt: at("no_contact_confirmed_at"),
  noContactConfirmedBy: text("no_contact_confirmed_by"),
  noContactNote: text("no_contact_note"),
  createdAt: at("created_at").notNull(),
});

// Sign-in (Better Auth). Platform-level: a person, who may be staff at more than one operator.
// The field names are the ones Better Auth asks for. It fills every timestamp itself.

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  twoFactorEnabled: boolean("two_factor_enabled").default(false),
  createdAt: at("created_at").notNull(),
  updatedAt: at("updated_at").notNull(),
});

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: at("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [index("auth_sessions_user_idx").on(t.userId)],
);

export const authAccounts = pgTable(
  "auth_accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: at("access_token_expires_at"),
    refreshTokenExpiresAt: at("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [index("auth_accounts_user_idx").on(t.userId)],
);

export const authVerifications = pgTable(
  "auth_verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: at("expires_at").notNull(),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [index("auth_verifications_identifier_idx").on(t.identifier)],
);

export const twoFactors = pgTable(
  "two_factors",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    verified: boolean("verified").default(true),
    failedVerificationCount: integer("failed_verification_count").default(0),
    lockedUntil: at("locked_until"),
  },
  (t) => [index("two_factors_user_idx").on(t.userId), index("two_factors_secret_idx").on(t.secret)],
);

/**
 * Tries at the sign-in and the forgotten-password forms, kept to hold an address that is being
 * guessed at (lib/auth/limits.ts). Platform-level, like the accounts. Old rows are pruned.
 */
export const signInAttempts = pgTable(
  "sign_in_attempts",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    /** "password" (a sign-in with a password) or "reset" (a forgotten-password request). */
    kind: text("kind").notNull(),
    email: text("email").notNull(),
    /** The network address the try came from, as the proxy in front says. Null when there is none. */
    ip: text("ip"),
    ok: boolean("ok").notNull(),
    at: at("at").notNull(),
    /** Set when the platform owner lifted a hold: the try stays on record and is no longer counted. */
    clearedAt: at("cleared_at"),
  },
  (t) => [index("sign_in_attempts_email_idx").on(t.kind, t.email, t.at), index("sign_in_attempts_ip_idx").on(t.kind, t.ip, t.at)],
);

/**
 * Staff at an operator. One person may hold several roles. A member of the sample operator may
 * have no sign-in: the demo switcher stands in for one there. A removed member keeps the row, so
 * every record they made still names them.
 */
export const orgMembers = pgTable(
  "org_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    userId: text("user_id").references(() => users.id),
    displayName: text("display_name").notNull(),
    initials: text("initials").notNull(),
    roles: text("roles").array().notNull(),
    createdAt: at("created_at").notNull(),
    removedAt: at("removed_at"),
    /**
     * Set on the one member a platform owner works as during support access: the platform owner's
     * own membership on Londa's side. Such a member has no sign-in and is never listed as staff.
     */
    supportFor: uuid("support_for"),
  },
  (t) => [index("org_members_org_idx").on(t.orgId), uniqueIndex("org_members_org_user_idx").on(t.orgId, t.userId)],
);

/** An invitation to join an operator with given roles. Only the hash of its token is kept. */
export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    email: text("email").notNull(),
    roles: text("roles").array().notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    invitedByMemberId: uuid("invited_by_member_id").references(() => orgMembers.id),
    invitedByLabel: text("invited_by_label").notNull(),
    createdAt: at("created_at").notNull(),
    expiresAt: at("expires_at").notNull(),
    acceptedAt: at("accepted_at"),
    acceptedMemberId: uuid("accepted_member_id").references(() => orgMembers.id),
    revokedAt: at("revoked_at"),
  },
  (t) => [index("invitations_org_idx").on(t.orgId), index("invitations_email_idx").on(t.email)],
);

/**
 * Platform-level services Londa calls: one row per card on the Integrations page. A key is held
 * only encrypted (AES-256-GCM, lib/secrets.ts) and is never shown again after it is saved.
 */
export const integrations = pgTable("integrations", {
  /** "ai" or "email". */
  id: text("id").primaryKey(),
  /** "openai" or "anthropic" for ai; "resend" for email. */
  provider: text("provider").notNull(),
  on: boolean("on").notNull().default(false),
  settings: jsonb("settings").$type<Record<string, string>>().notNull().default({}),
  secretCipher: text("secret_cipher"),
  /** The last four characters of the key, so the owner can tell which key is saved. */
  secretHint: text("secret_hint"),
  updatedAt: at("updated_at").notNull(),
  updatedByLabel: text("updated_by_label").notNull(),
  lastTestAt: at("last_test_at"),
  lastTestOk: boolean("last_test_ok"),
  lastTestMessage: text("last_test_message"),
});

/**
 * Every email Londa writes. With no email service switched on it is kept here and not sent, and
 * says so. Platform-level: the recipients are staff, never players.
 */
export const emailLog = pgTable(
  "email_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    to: text("to").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    /** "invite", "reset", "verify" or "test". */
    purpose: text("purpose").notNull(),
    /** "kept" (no service on), "sent" or "failed". */
    status: text("status").notNull(),
    providerMessageId: text("provider_message_id"),
    error: text("error"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("email_log_to_idx").on(t.to, t.id)],
);

/** One record per imported file: who, when, what it covered. Rows arrive in Phase 1. */
export const imports = pgTable(
  "imports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    kind: text("kind").notNull(),
    fileName: text("file_name").notNull(),
    fileHash: text("file_hash").notNull(),
    importedBy: uuid("imported_by").references(() => orgMembers.id),
    status: text("status").notNull(),
    rowsRead: integer("rows_read").notNull().default(0),
    rowsSetAside: integer("rows_set_aside").notNull().default(0),
    rowsAdded: integer("rows_added").notNull().default(0),
    rowsUpdated: integer("rows_updated").notNull().default(0),
    /** The file's own column names, as read from its first line. */
    headers: jsonb("headers").$type<string[]>(),
    /** Londa field name to the file's column name. */
    mapping: jsonb("mapping").$type<Record<string, string | null>>(),
    /** What the check step found. Shown on screen, never recomputed from memory. */
    checkResult: jsonb("check_result").$type<Record<string, unknown>>(),
    /** How the file's values are read (Phase 10A.7): separator, time layouts, rand or cents, its own words. */
    reading: jsonb("reading").$type<Record<string, unknown>>(),
    /** The shapes of the file's columns, read at upload. Cleared once the file is committed or dropped. */
    profile: jsonb("profile").$type<Record<string, unknown>>(),
    /** Why the file was refused, in words fit for the screen. */
    refusal: text("refusal"),
    /** Where the uploaded file waits until it is committed or refused. Removed afterwards. */
    stagedPath: text("staged_path"),
    dataFrom: at("data_from"),
    dataTo: at("data_to"),
    createdAt: at("created_at").notNull(),
    committedAt: at("committed_at"),
  },
  (t) => [index("imports_org_committed_idx").on(t.orgId, t.committedAt)],
);

/** Who did what, when and why (Rule 13). Rows are only ever added. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    actorMemberId: uuid("actor_member_id").references(() => orgMembers.id),
    /** The actor's name as it was at the time, so the row still reads if the member changes. */
    actorLabel: text("actor_label").notNull(),
    action: text("action").notNull(),
    subjectType: text("subject_type"),
    subjectId: text("subject_id"),
    reason: text("reason"),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    at: at("at").notNull(),
    /**
     * The seal (migration 0008). The database fills both as the row is written: the seal of the
     * entry before, and the SHA-256 of that seal with this entry's own fields. Change or remove
     * an entry and every seal after it stops matching. Nothing in the app writes these.
     */
    prevHash: text("prev_hash"),
    hash: text("hash").notNull().default(""),
  },
  (t) => [index("audit_log_org_at_idx").on(t.orgId, t.at), index("audit_log_subject_idx").on(t.orgId, t.subjectType, t.subjectId), index("audit_log_org_id_idx").on(t.orgId, t.id)],
);

const cents = (name: string) => bigint(name, { mode: "number" });

/** A saved column mapping per operator and file kind, so week two is two clicks. */
export const importMappings = pgTable(
  "import_mappings",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    kind: text("kind").notNull(),
    mapping: jsonb("mapping").$type<Record<string, string | null>>().notNull(),
    /** How this operator's files of this kind are read, as last confirmed. */
    reading: jsonb("reading").$type<Record<string, unknown>>(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.kind] })],
);

/** Rows set aside by validation, each with its reason. Never silently dropped. */
export const importRejects = pgTable(
  "import_rejects",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    importId: uuid("import_id").notNull().references(() => imports.id),
    rowNumber: integer("row_number").notNull(),
    reason: text("reason").notNull(),
    raw: jsonb("raw").$type<Record<string, string>>(),
  },
  (t) => [index("import_rejects_import_idx").on(t.orgId, t.importId)],
);

/**
 * Players are codes, not people (Rule 4). The operator keeps the key. This row is the newest
 * snapshot from the players file. History of consent and exclusions is built in Phase 5.
 */
export const players = pgTable(
  "players",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    playerCode: text("player_code").notNull(),
    registeredAt: at("registered_at").notNull(),
    status: text("status").notNull(),
    marketingOptIn: boolean("marketing_opt_in").notNull(),
    optInChannel: text("opt_in_channel").notNull(),
    optInAt: at("opt_in_at"),
    selfExcluded: boolean("self_excluded").notNull(),
    exclusionRequestedAt: at("exclusion_requested_at"),
    exclusionAppliedAt: at("exclusion_applied_at"),
    exclusionEndsAt: at("exclusion_ends_at"),
    breakUntil: at("break_until"),
    depositLimitDailyCents: cents("deposit_limit_daily_cents"),
    depositLimitMonthlyCents: cents("deposit_limit_monthly_cents"),
    firstImportId: uuid("first_import_id").notNull().references(() => imports.id),
    lastImportId: uuid("last_import_id").notNull().references(() => imports.id),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.playerCode] })],
);

export const deposits = pgTable(
  "deposits",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    depositId: text("deposit_id").notNull(),
    playerCode: text("player_code").notNull(),
    at: at("at").notNull(),
    amountCents: cents("amount_cents").notNull(),
    method: text("method").notNull(),
    status: text("status").notNull(),
    importId: uuid("import_id").notNull().references(() => imports.id),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.depositId] }), index("deposits_player_at_idx").on(t.orgId, t.playerCode, t.at)],
);

export const withdrawals = pgTable(
  "withdrawals",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    withdrawalId: text("withdrawal_id").notNull(),
    playerCode: text("player_code").notNull(),
    requestedAt: at("requested_at").notNull(),
    amountCents: cents("amount_cents").notNull(),
    status: text("status").notNull(),
    completedAt: at("completed_at"),
    importId: uuid("import_id").notNull().references(() => imports.id),
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.withdrawalId] }),
    index("withdrawals_player_at_idx").on(t.orgId, t.playerCode, t.requestedAt),
  ],
);

export const bets = pgTable(
  "bets",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    betId: text("bet_id").notNull(),
    playerCode: text("player_code").notNull(),
    placedAt: at("placed_at").notNull(),
    product: text("product").notNull(),
    marketGroup: text("market_group").notNull(),
    stakeCents: cents("stake_cents").notNull(),
    payoutCents: cents("payout_cents").notNull(),
    settledAt: at("settled_at"),
    fundedByBonus: boolean("funded_by_bonus").notNull(),
    /** The game in the operator's game list, when the file names one (Phase 10A). */
    gameId: text("game_id"),
    importId: uuid("import_id").notNull().references(() => imports.id),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.betId] }), index("bets_player_at_idx").on(t.orgId, t.playerCode, t.placedAt)],
);

/** The operator's list of games (Phase 10A): what each game id is, and which product it belongs to. */
export const games = pgTable(
  "games",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    gameId: text("game_id").notNull(),
    gameName: text("game_name").notNull(),
    /** One of lib/engine/products.ts PRODUCTS. */
    product: text("product").notNull(),
    provider: text("provider"),
    importId: uuid("import_id").notNull().references(() => imports.id),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.gameId] })],
);

/**
 * Game sessions (Phase 10A): one row per player per session on one game. How casino play comes
 * in. Its product is the session's own when the file gives one, else the game list's.
 */
export const gameSessions = pgTable(
  "game_sessions",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    sessionId: text("session_id").notNull(),
    playerCode: text("player_code").notNull(),
    gameId: text("game_id").notNull(),
    startedAt: at("started_at").notNull(),
    endedAt: at("ended_at").notNull(),
    rounds: integer("rounds").notNull(),
    stakedCents: cents("staked_cents").notNull(),
    wonCents: cents("won_cents").notNull(),
    bonusStakedCents: cents("bonus_staked_cents"),
    maxStakeCents: cents("max_stake_cents"),
    product: text("product"),
    importId: uuid("import_id").notNull().references(() => imports.id),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.sessionId] }), index("game_sessions_player_at_idx").on(t.orgId, t.playerCode, t.startedAt)],
);

export const bonuses = pgTable(
  "bonuses",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    bonusId: text("bonus_id").notNull(),
    playerCode: text("player_code").notNull(),
    grantedAt: at("granted_at").notNull(),
    kind: text("kind").notNull(),
    amountCents: cents("amount_cents").notNull(),
    wageringMetAt: at("wagering_met_at"),
    importId: uuid("import_id").notNull().references(() => imports.id),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.bonusId] }), index("bonuses_player_at_idx").on(t.orgId, t.playerCode, t.grantedAt)],
);

/** The limits file has no row id, so a change is known by player, time and kind. */
export const limitChanges = pgTable(
  "limit_changes",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    playerCode: text("player_code").notNull(),
    at: at("at").notNull(),
    kind: text("kind").notNull(),
    oldValue: cents("old_value"),
    newValue: cents("new_value"),
    importId: uuid("import_id").notNull().references(() => imports.id),
  },
  (t) => [unique("limit_changes_natural_key").on(t.orgId, t.playerCode, t.at, t.kind)],
);

/**
 * The seventh file (Phase 9): what the operator's own sending tool sent, and to whom. Londa sends
 * nothing. It reads this file to name every message that reached a player it held back.
 */
export const sends = pgTable(
  "sends",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    sendId: text("send_id").notNull(),
    playerCode: text("player_code").notNull(),
    sentAt: at("sent_at").notNull(),
    channel: text("channel").notNull(),
    campaign: text("campaign").notNull(),
    /** marketing or service. Empty in the file means marketing: the stricter reading. */
    purpose: text("purpose"),
    importId: uuid("import_id").notNull().references(() => imports.id),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.sendId] }), index("sends_player_idx").on(t.orgId, t.playerCode, t.sentAt), index("sends_at_idx").on(t.orgId, t.sentAt)],
);

// ---------------------------------------------------------------------------------------------
// The player model (Phase 2). Everything below is rebuilt from the raw rows above and can be
// thrown away and built again. Days are South African days.
// ---------------------------------------------------------------------------------------------

const day = (name: string) => date(name, { mode: "string" });

/**
 * What an import touched and the model has not caught up with yet. A row is written in the same
 * transaction as the raw rows. A null day means "every day of this player": it is written when a
 * row that already existed was changed, because the day it used to sit on is not known.
 */
export const rollupDirty = pgTable(
  "rollup_dirty",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    playerCode: text("player_code").notNull(),
    day: day("day"),
  },
  (t) => [unique("rollup_dirty_key").on(t.orgId, t.playerCode, t.day).nullsNotDistinct()],
);

export type MethodTotals = Record<string, { count: number; cents: number }>;
/** Per product: bets or sessions (count), stake, payout, and for sessions the rounds played. */
export type ProductTotals = Record<string, { count: number; stake: number; payout: number; rounds?: number }>;
export type Counts = Record<string, number>;

/** One player, one day: the facts the rules read. */
export const playerDays = pgTable(
  "player_days",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    playerCode: text("player_code").notNull(),
    day: day("day").notNull(),
    /** Successful deposits. */
    depCount: integer("dep_count").notNull(),
    depCents: cents("dep_cents").notNull(),
    /** Deposits that failed or were declined. */
    depFailedCount: integer("dep_failed_count").notNull(),
    depByMethod: jsonb("dep_by_method").$type<MethodTotals>().notNull(),
    /** Bets by the day they were placed. */
    betCount: integer("bet_count").notNull(),
    stakeCents: cents("stake_cents").notNull(),
    payoutCents: cents("payout_cents").notNull(),
    betsByProduct: jsonb("bets_by_product").$type<ProductTotals>().notNull(),
    /** Bets by hour band: night (00 to 05), morning (05 to 12), afternoon (12 to 18), evening (18 to 24). */
    betsByBand: jsonb("bets_by_band").$type<Counts>().notNull(),
    /** Bets by market group, for the usual-market signal. */
    betsByMarket: jsonb("bets_by_market").$type<Counts>().notNull(),
    /** Game sessions started that day (Phase 10A). Their stakes and wins are in the totals above. */
    sessionCount: integer("session_count").notNull().default(0),
    rounds: integer("rounds").notNull().default(0),
    /** Minutes of play on the day: every session joined, so two games at once count once. */
    playMinutes: integer("play_minutes").notNull().default(0),
    /** Of those, minutes between 00:00 and 05:00. */
    nightMinutes: integer("night_minutes").notNull().default(0),
    /** Payouts by the day the bet settled (a session's win by the day it ended). This is what moves the balance. */
    settledPayoutCents: cents("settled_payout_cents").notNull(),
    wdRequestedCount: integer("wd_requested_count").notNull(),
    wdRequestedCents: cents("wd_requested_cents").notNull(),
    wdPaidCount: integer("wd_paid_count").notNull(),
    wdPaidCents: cents("wd_paid_cents").notNull(),
    /** Cancelled by the player, counted on the day it was cancelled. */
    wdCancelledCount: integer("wd_cancelled_count").notNull(),
    /** Money back in the balance: requests cancelled or rejected that day. */
    wdReturnedCents: cents("wd_returned_cents").notNull(),
    bonusCount: integer("bonus_count").notNull(),
    bonusCents: cents("bonus_cents").notNull(),
    limitChanges: integer("limit_changes").notNull(),
    /** Deposit limits raised or removed. */
    depositLimitRaises: integer("deposit_limit_raises").notNull(),
    /** What the day did to the balance. */
    netCents: cents("net_cents").notNull(),
    /**
     * Estimated, never received (Appendix A). Rebuilt from deposits, stakes, payouts, withdrawals
     * and bonuses, taking the balance as zero before the first row seen.
     */
    balanceEstCents: cents("balance_est_cents").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.playerCode, t.day] }), index("player_days_day_idx").on(t.orgId, t.day)],
);

/** The market calendar: how many players bet on a league or draw each day. No fixture list is imported. */
export const marketDays = pgTable(
  "market_days",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    marketGroup: text("market_group").notNull(),
    day: day("day").notNull(),
    players: integer("players").notNull(),
    bets: integer("bets").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.marketGroup, t.day] })],
);

/** One row per player with any activity: what the Players table shows. */
export const playerFacts = pgTable(
  "player_facts",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    playerCode: text("player_code").notNull(),
    firstActiveDay: day("first_active_day").notNull(),
    /** The last day with a bet, a deposit attempt or a withdrawal request. */
    lastActiveDay: day("last_active_day"),
    lastBetDay: day("last_bet_day"),
    lastDepositDay: day("last_deposit_day"),
    products: text("products").array().notNull(),
    balanceEstCents: cents("balance_est_cents").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.playerCode] }), index("player_facts_last_active_idx").on(t.orgId, t.lastActiveDay)],
);

export type MarketHabit = Record<string, { daysBet: number; rounds: number }>;

/**
 * A player's own normal, measured over a window that leaves out the 14 days before `asOf`, so
 * recent behaviour is compared against what came before it.
 */
export const playerBaselines = pgTable(
  "player_baselines",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    playerCode: text("player_code").notNull(),
    asOf: day("as_of").notNull(),
    windowFrom: day("window_from").notNull(),
    windowTo: day("window_to").notNull(),
    betDays: integer("bet_days").notNull(),
    betCount: integer("bet_count").notNull(),
    /** The median number of days between one betting day and the next. Null with fewer than two betting days. */
    usualGapDays: doublePrecision("usual_gap_days"),
    /** The longest the player went between betting days inside the window. */
    longestGapDays: integer("longest_gap_days"),
    medianStakeCents: cents("median_stake_cents"),
    /** The median stake for each product: a bet's stake, or a session's stake per round (Phase 10A). */
    medianStakeByProduct: jsonb("median_stake_by_product").$type<Record<string, number>>().notNull().default({}),
    depCount: integer("dep_count").notNull(),
    depDays: integer("dep_days").notNull(),
    depCents: cents("dep_cents").notNull(),
    /** The average successful deposit. */
    usualDepositCents: cents("usual_deposit_cents"),
    products: jsonb("products").$type<Counts>().notNull(),
    hours: jsonb("hours").$type<Counts>().notNull(),
    /** For each market group: days the player bet on it, and days it ran (the market calendar). */
    markets: jsonb("markets").$type<MarketHabit>().notNull(),
    /** For each market group, days bet on each weekday (0 is Monday) inside the window. */
    marketWeekdays: jsonb("market_weekdays").$type<Record<string, Record<string, number>>>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.playerCode, t.asOf] })],
);

// ---------------------------------------------------------------------------------------------
// The engine's record (Phase 3). A run can always be regenerated from the raw rows and its rule set.
// ---------------------------------------------------------------------------------------------

/** A rule set is a versioned document: which signals are on, and their thresholds. */
export const ruleSets = pgTable(
  "rule_sets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    version: integer("version").notNull(),
    document: jsonb("document").notNull(),
    note: text("note").notNull(),
    createdBy: uuid("created_by").references(() => orgMembers.id),
    createdAt: at("created_at").notNull(),
  },
  (t) => [unique("rule_sets_org_version").on(t.orgId, t.version)],
);

/** One scoring of one week. The week's lists are built from the data up to `asOf`, the Sunday before it. */
export const runs = pgTable(
  "runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    weekId: text("week_id").notNull(),
    asOf: day("as_of").notNull(),
    ruleSetId: uuid("rule_set_id").notNull().references(() => ruleSets.id),
    ruleSetVersion: integer("rule_set_version").notNull(),
    playersScored: integer("players_scored").notNull(),
    /** Counts by signal and level, how many players quiet-after-harm silenced, and the signals skipped with why. */
    stats: jsonb("stats").notNull(),
    ranAt: at("ran_at").notNull(),
    /** When this week's lists were first built. Once that calendar week is over, the week is frozen and is never scored again. */
    firstScoredAt: at("first_scored_at").notNull(),
    /** Set when the platform owner grants a request to reopen a frozen week: it may be scored again until then. */
    reopenedUntil: at("reopened_until"),
  },
  (t) => [unique("runs_org_week").on(t.orgId, t.weekId)],
);

/** A player with at least one signal in a run, and where that leaves them. */
export const runPlayers = pgTable(
  "run_players",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    runId: uuid("run_id").notNull().references(() => runs.id, { onDelete: "cascade" }),
    playerCode: text("player_code").notNull(),
    keepLevel: text("keep_level").notNull(),
    protectLevel: text("protect_level").notNull(),
    /** True when a Keep signal fired and was silenced by quiet after harm (Rule 5). */
    keepSilenced: boolean("keep_silenced").notNull(),
  },
  (t) => [primaryKey({ columns: [t.runId, t.playerCode] }), index("run_players_player_idx").on(t.orgId, t.playerCode)],
);

/** One signal raised for one player in one run. The reason line is written from `values`. */
export const flags = pgTable(
  "flags",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    runId: uuid("run_id").notNull().references(() => runs.id, { onDelete: "cascade" }),
    playerCode: text("player_code").notNull(),
    list: text("list").notNull(),
    signalId: text("signal_id").notNull(),
    values: jsonb("values").notNull(),
    observedOn: day("observed_on").notNull(),
    /** A Keep signal that fired but is not shown, because of harm in the recent past. */
    silenced: boolean("silenced").notNull(),
  },
  (t) => [unique("flags_run_player_signal").on(t.runId, t.playerCode, t.signalId), index("flags_player_idx").on(t.orgId, t.playerCode)],
);

// ---------------------------------------------------------------------------------------------
// The daily work (Phase 4): who owns a row, who was contacted, what was done.
// ---------------------------------------------------------------------------------------------

/** The member of staff who owns a player on a list for a week. */
export const assignments = pgTable(
  "assignments",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    weekId: text("week_id").notNull(),
    list: text("list").notNull(),
    playerCode: text("player_code").notNull(),
    ownerMemberId: uuid("owner_member_id").notNull().references(() => orgMembers.id),
    assignedByMemberId: uuid("assigned_by_member_id").notNull().references(() => orgMembers.id),
    assignedAt: at("assigned_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.weekId, t.list, t.playerCode] })],
);

/** A Keep player was contacted. Entries are never edited, only followed by another. */
export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    weekId: text("week_id").notNull(),
    playerCode: text("player_code").notNull(),
    channel: text("channel").notNull(),
    offer: text("offer").notNull(),
    byMemberId: uuid("by_member_id").notNull().references(() => orgMembers.id),
    byLabel: text("by_label").notNull(),
    at: at("at").notNull(),
  },
  (t) => [index("contacts_week_idx").on(t.orgId, t.weekId, t.playerCode), index("contacts_player_idx").on(t.orgId, t.playerCode)],
);

/** What staff did about a Protect player (Appendix D). The note is required. Entries are never edited. */
export const actions = pgTable(
  "actions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    weekId: text("week_id").notNull(),
    playerCode: text("player_code").notNull(),
    action: text("action").notNull(),
    note: text("note").notNull(),
    byMemberId: uuid("by_member_id").notNull().references(() => orgMembers.id),
    byLabel: text("by_label").notNull(),
    at: at("at").notNull(),
  },
  (t) => [index("actions_week_idx").on(t.orgId, t.weekId, t.playerCode), index("actions_player_idx").on(t.orgId, t.playerCode)],
);

// ---------------------------------------------------------------------------------------------
// The lock, consent and exclusions (Phase 5).
// ---------------------------------------------------------------------------------------------

/**
 * A lock that persists. `protect` is created by the weekly run when a player reaches Concern or
 * Act now, and lasts until a protection officer releases it. `under_review` is placed and ended
 * by a protection officer, each time with a note. Self-exclusion and breaks are not here: they
 * are read from the operator's own record and end when that record says so.
 */
export const locks = pgTable(
  "locks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    playerCode: text("player_code").notNull(),
    kind: text("kind").notNull(),
    /** Protect only: the strongest level the player reached while the lock was open. */
    level: text("level"),
    /** Protect: the Sunday of the first run that saw the harm. Under review: the day it was placed. */
    since: day("since").notNull(),
    /** Protect only: the Sunday of the newest run that still had the player at Concern or Act now. */
    lastHarmAsOf: day("last_harm_as_of"),
    createdAt: at("created_at").notNull(),
    placedByMemberId: uuid("placed_by_member_id").references(() => orgMembers.id),
    placedByLabel: text("placed_by_label"),
    placeNote: text("place_note"),
    endedAt: at("ended_at"),
    endedByMemberId: uuid("ended_by_member_id").references(() => orgMembers.id),
    endedByLabel: text("ended_by_label"),
    endNote: text("end_note"),
  },
  (t) => [
    index("locks_player_idx").on(t.orgId, t.playerCode),
    uniqueIndex("locks_one_open").on(t.orgId, t.playerCode, t.kind).where(sql`ended_at is null`),
  ],
);

/**
 * The players file is a snapshot. Each import is compared with what was held before, and every
 * change to consent, an exclusion or a break is kept here with the import it was first seen in.
 */
export const standingEvents = pgTable(
  "standing_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    playerCode: text("player_code").notNull(),
    importId: uuid("import_id").notNull().references(() => imports.id),
    /** consent_opted_in, consent_not_opted_in, exclusion_started, exclusion_ended, break_started, break_ended */
    kind: text("kind").notNull(),
    /** The values the file carried: channel and date for consent, the three dates of an exclusion, the end of a break. */
    detail: jsonb("detail").$type<Record<string, string | null>>().notNull(),
    at: at("at").notNull(),
  },
  (t) => [index("standing_events_player_idx").on(t.orgId, t.playerCode, t.id), index("standing_events_kind_idx").on(t.orgId, t.kind)],
);

/** A saved promo list: the filters, the sentence that says them, who was held back and why, and the codes. */
export const promoLists = pgTable(
  "promo_lists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    name: text("name").notNull(),
    weekId: text("week_id").notNull(),
    filters: jsonb("filters").$type<Record<string, string>>().notNull(),
    sentence: text("sentence").notNull(),
    matched: integer("matched").notNull(),
    included: integer("included").notNull(),
    /** Players refused by promotable(), counted by reason. */
    heldBack: jsonb("held_back").$type<Record<string, number>>().notNull(),
    codes: text("codes").array().notNull(),
    /** The last day of data the list was built on. The export file is stamped with it. */
    dataTo: at("data_to").notNull(),
    builtByMemberId: uuid("built_by_member_id").notNull().references(() => orgMembers.id),
    builtByLabel: text("built_by_label").notNull(),
    builtAt: at("built_at").notNull(),
    exportCount: integer("export_count").notNull().default(0),
    lastExportedAt: at("last_exported_at"),
  },
  (t) => [index("promo_lists_org_idx").on(t.orgId, t.builtAt)],
);

/**
 * A month's evidence pack (ROADMAP.md Phase 7). A row is made when the pack is generated. Until
 * it is signed the figures are worked out from the records every time it is opened. Signing
 * freezes it: the document as it stood is stored with its hash and is never changed again.
 */
export const packs = pgTable(
  "packs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    /** The month, as "2026-11". */
    month: text("month").notNull(),
    /** Null when Londa generated it on the first of the month (Phase 14B). */
    generatedByMemberId: uuid("generated_by_member_id").references(() => orgMembers.id),
    generatedByLabel: text("generated_by_label").notNull(),
    generatedAt: at("generated_at").notNull(),
    signedByMemberId: uuid("signed_by_member_id").references(() => orgMembers.id),
    signedByLabel: text("signed_by_label"),
    signedAt: at("signed_at"),
    /** The whole document as signed, and its SHA-256. Null until signed. */
    html: text("html"),
    hash: text("hash"),
    /** The audit log as it stood at signing: how many entries, and the seal of the newest. Printed in the pack. */
    auditEntries: integer("audit_entries"),
    auditSeal: text("audit_seal"),
  },
  (t) => [unique("packs_org_month").on(t.orgId, t.month)],
);

/**
 * Something an operator cannot do alone, asked of the platform owner with a note: reopen a
 * frozen week, re-issue a signed pack. The platform owner grants or declines it with a note.
 * Rows are only added to and decided once.
 */
export const platformRequests = pgTable(
  "platform_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    /** "reopen_week" or "reissue_pack". */
    kind: text("kind").notNull(),
    /** The week ("2026-W48") or the month ("2026-11") it is about. */
    subject: text("subject").notNull(),
    note: text("note").notNull(),
    askedByMemberId: uuid("asked_by_member_id").notNull().references(() => orgMembers.id),
    askedByLabel: text("asked_by_label").notNull(),
    askedAt: at("asked_at").notNull(),
    /** "pending", "granted", "declined" or "withdrawn". */
    status: text("status").notNull(),
    decidedByMemberId: uuid("decided_by_member_id").references(() => orgMembers.id),
    decidedByLabel: text("decided_by_label"),
    decidedAt: at("decided_at"),
    decisionNote: text("decision_note"),
  },
  (t) => [index("platform_requests_org_idx").on(t.orgId, t.status)],
);

/** A signed pack that was re-issued: the document exactly as it was signed, kept for good. */
export const packIssues = pgTable(
  "pack_issues",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    month: text("month").notNull(),
    html: text("html").notNull(),
    hash: text("hash").notNull(),
    signedByLabel: text("signed_by_label").notNull(),
    signedAt: at("signed_at").notNull(),
    auditEntries: integer("audit_entries"),
    auditSeal: text("audit_seal"),
    supersededAt: at("superseded_at").notNull(),
    requestId: uuid("request_id").notNull().references(() => platformRequests.id),
  },
  (t) => [index("pack_issues_org_month_idx").on(t.orgId, t.month)],
);

/**
 * Work done in the background (Phase 11): checking and committing a file, bringing the player
 * model up to date, scoring weeks. One row per piece of work, so the screen can show how far it
 * has got, and so work that was interrupted is picked up where it stopped.
 */
export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The order the work was asked for in. The clock can be pinned, so the time alone does not say. */
    seq: bigserial("seq", { mode: "number" }).notNull(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    /** "import.check", "import.commit", "model.update" or "week.score". */
    kind: text("kind").notNull(),
    /** What the work is about: an import's id or a week's id. Null for the whole model. */
    subject: text("subject"),
    /** "queued", "running", "done" or "failed". */
    status: text("status").notNull().default("queued"),
    /** Where it has got to, in words for the screen, with a count when there is one. */
    step: text("step"),
    done: integer("done"),
    total: integer("total"),
    /** The sentence shown when it failed. */
    error: text("error"),
    /** What the work needs that is not on its subject, and what it has already finished. */
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    byMemberId: uuid("by_member_id").references(() => orgMembers.id),
    byLabel: text("by_label").notNull(),
    /** How many times it has been started. More than one means it was interrupted and picked up again. */
    attempts: integer("attempts").notNull().default(0),
    createdAt: at("created_at").notNull(),
    startedAt: at("started_at"),
    finishedAt: at("finished_at"),
  },
  (t) => [index("jobs_org_subject_idx").on(t.orgId, t.subject, t.createdAt), index("jobs_org_status_idx").on(t.orgId, t.status)],
);

/**
 * Each file sent to the import, kept to hold an operator that sends too many too fast
 * (lib/import/limits.ts). On real time, like the sign-in tries. Old rows are pruned.
 */
export const uploadAttempts = pgTable(
  "upload_attempts",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    memberId: uuid("member_id"),
    /** False when the file was turned away for coming too fast. */
    ok: boolean("ok").notNull(),
    at: at("at").notNull(),
  },
  (t) => [index("upload_attempts_org_idx").on(t.orgId, t.at)],
);

/**
 * Raw rows past the period agreed with the operator (Phase 12). The report comes first: what
 * would go, table by table. Nothing is deleted until an operator admin says so, by name.
 */
export const retentionReports = pgTable(
  "retention_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    months: integer("months").notNull(),
    /** Rows before this day are past the period. */
    cutoff: date("cutoff").notNull(),
    /** Rows past the period, by table, as counted when the report was made. */
    counts: jsonb("counts").$type<Record<string, number>>().notNull(),
    total: bigint("total", { mode: "number" }).notNull(),
    /** "waiting", "deleting", "deleted" or "replaced" (a newer report took its place). */
    status: text("status").notNull(),
    madeAt: at("made_at").notNull(),
    madeBy: text("made_by").notNull(),
    decidedByMemberId: uuid("decided_by_member_id").references(() => orgMembers.id),
    decidedByLabel: text("decided_by_label"),
    decidedAt: at("decided_at"),
    note: text("note"),
    /** Rows actually deleted, by table. */
    removed: jsonb("removed").$type<Record<string, number>>(),
    finishedAt: at("finished_at"),
  },
  (t) => [index("retention_reports_org_idx").on(t.orgId, t.status)],
);

/**
 * An operator leaving (Phase 12): its records exported, its data deleted, and a certificate of
 * what was removed and what was kept. The row outlives the operator's data.
 */
export const exits = pgTable(
  "exits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    /** "exporting", "deleting", "done" or "failed". */
    status: text("status").notNull(),
    reason: text("reason").notNull(),
    /** The platform owner who asked: a member on Londa's own side. */
    askedByMemberId: uuid("asked_by_member_id").notNull().references(() => orgMembers.id),
    askedByLabel: text("asked_by_label").notNull(),
    askedAt: at("asked_at").notNull(),
    /** The export: its name on disk, size, SHA-256, and the files inside with their own hashes. */
    exportFile: text("export_file"),
    exportBytes: bigint("export_bytes", { mode: "number" }),
    exportHash: text("export_hash"),
    exportFiles: jsonb("export_files").$type<Array<{ name: string; rows: number | null; sha256: string }>>(),
    exportRemovedAt: at("export_removed_at"),
    exportRemovedBy: text("export_removed_by"),
    /** Rows deleted, by table. Filled as each table is emptied, so an interrupted exit loses no count. */
    removed: jsonb("removed").$type<Record<string, number>>().notNull().default(sql`'{}'::jsonb`),
    /** What was kept, and why, in the words printed on the certificate. */
    kept: jsonb("kept").$type<Array<{ what: string; count: number; why: string }>>(),
    certificateHtml: text("certificate_html"),
    certificateHash: text("certificate_hash"),
    finishedAt: at("finished_at"),
  },
  (t) => [index("exits_org_idx").on(t.orgId)],
);

/**
 * The breach register (Phase 12): every time personal information was, or may have been, reached
 * by someone who should not have. Londa's own record, kept by the platform owner. It belongs to
 * no one operator, because a breach may touch several.
 */
export const breaches = pgTable("breaches", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** "B-2026-001": the year it was found and its number in that year. */
  ref: text("ref").notNull().unique(),
  title: text("title").notNull(),
  what: text("what").notNull(),
  /** What kinds of information were reached, in words. */
  dataKinds: text("data_kinds").notNull(),
  foundAt: at("found_at").notNull(),
  foundHow: text("found_how").notNull(),
  /** The operators whose records were or may have been reached. */
  operators: jsonb("operators").$type<Array<{ id: string; name: string }>>().notNull(),
  /** How many people, as far as is known, in words ("about 400", "not yet known"). */
  people: text("people").notNull(),
  /** "open", "contained" or "closed". */
  status: text("status").notNull(),
  recordedByMemberId: uuid("recorded_by_member_id").notNull().references(() => orgMembers.id),
  recordedByLabel: text("recorded_by_label").notNull(),
  recordedAt: at("recorded_at").notNull(),
});

/** What was done about a breach, step by step. Rows are only added. */
export const breachSteps = pgTable(
  "breach_steps",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    breachId: uuid("breach_id").notNull().references(() => breaches.id),
    /** "contained", "operators_told", "regulator_told", "people_told", "closed" or "note". */
    kind: text("kind").notNull(),
    note: text("note").notNull(),
    /** When it was done, as the person recording it says. */
    doneAt: at("done_at").notNull(),
    byMemberId: uuid("by_member_id").notNull().references(() => orgMembers.id),
    byLabel: text("by_label").notNull(),
    recordedAt: at("recorded_at").notNull(),
  },
  (t) => [index("breach_steps_breach_idx").on(t.breachId, t.id)],
);

/**
 * Support access (Phase 12A): a platform owner working inside one operator for a short time, with
 * a reason. While it is open they are that operator's "Londa support" member, and everything they
 * do is in the operator's audit log under that name. A row is only ever ended, never changed.
 */
export const supportSessions = pgTable(
  "support_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The operator being worked in. */
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    /** The platform owner: their sign-in, and their membership on Londa's own side. */
    userId: text("user_id").notNull().references(() => users.id),
    platformMemberId: uuid("platform_member_id").notNull().references(() => orgMembers.id),
    /** The operator's "Londa support" member they work as. */
    memberId: uuid("member_id").notNull().references(() => orgMembers.id),
    byLabel: text("by_label").notNull(),
    reason: text("reason").notNull(),
    startedAt: at("started_at").notNull(),
    expiresAt: at("expires_at").notNull(),
    endedAt: at("ended_at"),
    /** "ended" by the person, or "replaced" by a newer one. One that ran out has neither. */
    endedHow: text("ended_how"),
  },
  (t) => [index("support_sessions_org_idx").on(t.orgId, t.startedAt), index("support_sessions_user_idx").on(t.userId, t.expiresAt)],
);

/**
 * A connector (Phase 14A): a standing way for an operator's files to arrive without anyone
 * uploading them. "drop": the operator's system puts files in its own folder on Londa's files
 * box. "pull": Londa fetches them from the operator's own server. The platform owner sets one up;
 * the operator's admin switches it on and says when files are due.
 */
export const connectors = pgTable(
  "connectors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    /** "drop" or "pull". */
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    /** drop: the operator's account on the files box, and the public key it signs in with. */
    dropAccount: text("drop_account").unique(),
    publicKey: text("public_key"),
    /** drop: when the account was last made or changed on the files box. Null: not there yet. */
    provisionedAt: at("provisioned_at"),
    /** pull: the operator's server. */
    host: text("host"),
    port: integer("port"),
    username: text("username"),
    folder: text("folder"),
    /** pull: "password" or "key". The secret itself is kept only encrypted (lib/secrets.ts). */
    auth: text("auth"),
    secretCipher: text("secret_cipher"),
    secretHint: text("secret_hint"),
    /** pull: the server's key as first seen and confirmed. Another key is refused. */
    hostKey: text("host_key"),
    /** pull: a look with these details has worked. Cleared when any of them changes. */
    testedAt: at("tested_at"),
    on: boolean("on").notNull().default(false),
    switchedAt: at("switched_at"),
    switchedByLabel: text("switched_by_label"),
    /** How often Londa looks, when files are due, and what happens to rows it cannot read. */
    schedule: jsonb("schedule").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    nextLookAt: at("next_look_at"),
    lastLookAt: at("last_look_at"),
    lastLookOk: boolean("last_look_ok"),
    lastLookMessage: text("last_look_message"),
    /** Since when every look has failed. One audit entry and one email for the whole stretch. */
    failingSince: at("failing_since"),
    /** The newest due time that has been judged, and the kinds of file that had not come by then. */
    dueChecked: at("due_checked"),
    missing: text("missing").array().notNull().default(sql`'{}'::text[]`),
    createdAt: at("created_at").notNull(),
    createdByLabel: text("created_by_label").notNull(),
    removedAt: at("removed_at"),
    removedByLabel: text("removed_by_label"),
  },
  (t) => [index("connectors_org_idx").on(t.orgId)],
);

/** Every file a connector saw, and what became of it. The file itself is never kept here. */
export const connectorFiles = pgTable(
  "connector_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    connectorId: uuid("connector_id").notNull().references(() => connectors.id),
    name: text("name").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    modifiedAt: at("modified_at").notNull(),
    fileHash: text("file_hash"),
    importId: uuid("import_id").references(() => imports.id),
    /**
     * "fetching" (being read), "ready" (waiting for its check), "held" (a person must look),
     * "written" (rows in, weeks not yet scored), "imported", "refused", "duplicate" or "failed".
     */
    status: text("status").notNull(),
    note: text("note"),
    at: at("at").notNull(),
  },
  (t) => [index("connector_files_connector_idx").on(t.connectorId, t.at), index("connector_files_org_idx").on(t.orgId, t.at)],
);

/**
 * The weekly rhythm of one operator (Phase 14B): whether the Monday email goes out and when, and
 * what the clockwork has already done, so nothing is sent or made twice.
 */
export const rhythm = pgTable("rhythm", {
  orgId: uuid("org_id").primaryKey().references(() => orgs.id),
  weeklyOn: boolean("weekly_on").notNull().default(true),
  /** "HH:MM", South African time, on Monday. */
  weeklyAt: text("weekly_at").notNull().default("07:00"),
  /** The week ("2026-W49") whose Monday email has been written. */
  weeklySentWeek: text("weekly_sent_week"),
  /** The month ("2026-11") the clockwork has already looked at for its pack. */
  packCheckedMonth: text("pack_checked_month"),
  /** The week in which protection officers were last reminded of an unsigned pack. */
  packRemindedWeek: text("pack_reminded_week"),
  changedAt: at("changed_at"),
  changedByLabel: text("changed_by_label"),
});

/**
 * The audit log's seal as it stood at the end of each day. A copy is sent outside (the Monday
 * email, and the operator's own system through the API), so a log sealed again from end to end
 * no longer matches what was sent. Written once and never changed: the database refuses.
 */
export const auditAnchors = pgTable(
  "audit_anchors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    /** The South African day the seal closes. */
    day: day("day").notNull(),
    entries: integer("entries").notNull(),
    seal: text("seal").notNull(),
    at: at("at").notNull(),
  },
  (t) => [unique("audit_anchors_org_day").on(t.orgId, t.day)],
);

/**
 * A key an operator's own system (its CRM, its bonus engine) shows to ask Londa whether a player
 * may be promoted to. Only its SHA-256 is kept: the key itself is shown once, when it is made.
 */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    /** What the operator calls it: "CRM", "Bonus engine". */
    name: text("name").notNull(),
    /** The last four characters, to tell keys apart on screen. */
    hint: text("hint").notNull(),
    hash: text("hash").notNull().unique(),
    createdAt: at("created_at").notNull(),
    createdByLabel: text("created_by_label").notNull(),
    lastUsedAt: at("last_used_at"),
    /** How many questions it has asked. */
    asked: bigint("asked", { mode: "number" }).notNull().default(0),
    revokedAt: at("revoked_at"),
    revokedByLabel: text("revoked_by_label"),
  },
  (t) => [index("api_keys_org_idx").on(t.orgId)],
);

/**
 * Londa's own details (Phase 15): who invoices, where an EFT is paid, how long a pilot runs, and
 * whether operators are shown the plans. One row, kept by the platform owner in the console.
 * Nothing here is written in code: an invoice cannot be issued until the owner has filled it in.
 */
export const platformConfig = pgTable("platform_config", {
  /** Always "londa". */
  id: text("id").primaryKey(),
  /** Company name, registration, VAT number, address, contact and bank details, as typed. */
  details: jsonb("details").$type<Record<string, string>>().notNull().default({}),
  /** How many days a pilot runs when the owner starts one. */
  pilotDays: integer("pilot_days").notNull().default(60),
  /** Days an operator has to pay an invoice. Null until the owner sets it. */
  termsDays: integer("terms_days"),
  /** VAT in hundredths of a percent (1500 is 15%). Charged only when a VAT number is filled in. */
  vatBp: integer("vat_bp").notNull().default(1500),
  /** Whether operators see the plans and their prices. Off through the pilot. */
  plansShown: boolean("plans_shown").notNull().default(false),
  updatedAt: at("updated_at").notNull(),
  updatedByLabel: text("updated_by_label").notNull(),
});

/** The plans, kept by the platform owner. A draft is never shown to an operator or put on an invoice. */
export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  /** Active players this plan starts at, and ends at (null: no upper end). */
  minPlayers: integer("min_players").notNull(),
  maxPlayers: integer("max_players"),
  /** A month, before VAT. */
  monthlyCents: bigint("monthly_cents", { mode: "number" }).notNull(),
  /** "draft", "live" or "retired". */
  status: text("status").notNull().default("draft"),
  updatedAt: at("updated_at").notNull(),
  updatedByLabel: text("updated_by_label").notNull(),
});

/**
 * Where one operator stands with Londa (Phase 15): on a pilot, paying, or read-only. No row: no
 * terms have been set, and the operator works in full. Only the platform owner writes here. The
 * operator reads its own row. The one thing done without the owner, a pilot that ends becoming
 * read-only, is done by a function of the database that can do nothing else.
 */
export const billing = pgTable("billing", {
  orgId: uuid("org_id").primaryKey().references(() => orgs.id),
  /** "pilot", "paying" or "read_only". */
  stage: text("stage").notNull(),
  pilotStartedAt: at("pilot_started_at"),
  /** The pilot's last moment. After it the operator is read-only. */
  pilotEndsAt: at("pilot_ends_at"),
  /** The fewest days-to-go a reminder has been written for (14, 7, 1), so each is written once. */
  pilotReminded: integer("pilot_reminded"),
  planId: uuid("plan_id").references(() => plans.id),
  /** The agreed month, before VAT and before any discount. */
  monthlyCents: bigint("monthly_cents", { mode: "number" }),
  discountPercent: integer("discount_percent"),
  /** The last month ("2027-11") the discount applies to. */
  discountUntil: text("discount_until"),
  setupFeeCents: bigint("setup_fee_cents", { mode: "number" }),
  payingSince: at("paying_since"),
  readOnlyAt: at("read_only_at"),
  /** Why it is read-only. The operator reads this. */
  readOnlyReason: text("read_only_reason"),
  /** The stage it was at before it became read-only, to go back to. */
  stageBefore: text("stage_before"),
  /** Who Londa invoices: legal name, VAT number, address, where invoices are sent. */
  buyer: jsonb("buyer").$type<Record<string, string>>().notNull().default({}),
  changedAt: at("changed_at").notNull(),
  changedByLabel: text("changed_by_label").notNull(),
});

/**
 * Active players, month by month (Phase 15): how many of the operator's players placed a bet in
 * the 30 days to the month's end. A count only, worked out in the operator's own scope from its
 * own files. The platform owner reads the count and never a player.
 */
export const usageMonths = pgTable(
  "usage_months",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    /** "2026-11". */
    month: text("month").notNull(),
    activePlayers: integer("active_players").notNull(),
    countedAt: at("counted_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.month] })],
);

/**
 * An invoice from Londa to an operator, paid by EFT. A draft can be changed. Once issued it has a
 * number and carries Londa's details and the operator's as they were that day, and the database
 * lets nothing about it change but whether it is paid or void.
 */
export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    /** Given when it is issued, from one sequence, never reused. */
    number: text("number").unique(),
    /** "draft", "issued", "paid" or "void". */
    status: text("status").notNull().default("draft"),
    /** The month it is for ("2026-12"), when it is a month's fee. */
    period: text("period"),
    lines: jsonb("lines").$type<Array<{ text: string; cents: number }>>().notNull(),
    subtotalCents: bigint("subtotal_cents", { mode: "number" }).notNull(),
    vatBp: integer("vat_bp").notNull(),
    vatCents: bigint("vat_cents", { mode: "number" }).notNull(),
    totalCents: bigint("total_cents", { mode: "number" }).notNull(),
    /** Londa's details and the operator's, as they were when it was issued. */
    seller: jsonb("seller").$type<Record<string, string>>(),
    buyer: jsonb("buyer").$type<Record<string, string>>(),
    createdAt: at("created_at").notNull(),
    createdByLabel: text("created_by_label").notNull(),
    issuedAt: at("issued_at"),
    issuedByLabel: text("issued_by_label"),
    dueDay: day("due_day"),
    paidDay: day("paid_day"),
    /** What the bank statement showed. */
    paidNote: text("paid_note"),
    paidByLabel: text("paid_by_label"),
    voidAt: at("void_at"),
    voidReason: text("void_reason"),
  },
  (t) => [index("invoices_org_idx").on(t.orgId)],
);

// ---------------------------------------------------------------------------------------------
// The pilot (Phase 13): what the protection officer judged, what was agreed and answered, the
// counts the platform owner reads, mappings kept as templates, and wording in more languages.
// ---------------------------------------------------------------------------------------------

/**
 * A protection officer's verdict on one Protect flag: right, noise, or not sure. Entries are never
 * edited: a changed mind is a new entry, and the newest one for a flag counts.
 */
export const verdicts = pgTable(
  "verdicts",
  {
    /** A running number: of two entries about one flag, the higher is the newer, whatever the clock said. */
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    weekId: text("week_id").notNull(),
    playerCode: text("player_code").notNull(),
    signalId: text("signal_id").notNull(),
    verdict: text("verdict").notNull(),
    note: text("note"),
    /** The rule set the flag was raised with, so verdicts can be read version by version. */
    ruleSetVersion: integer("rule_set_version").notNull(),
    byMemberId: uuid("by_member_id").notNull().references(() => orgMembers.id),
    byLabel: text("by_label").notNull(),
    at: at("at").notNull(),
  },
  (t) => [index("verdicts_flag_idx").on(t.orgId, t.weekId, t.playerCode, t.signalId, t.at)],
);

/** What was agreed with a pilot operator and what it answered at the end. Written by the platform owner; the operator reads its own. */
export const pilotRecords = pgTable("pilot_records", {
  orgId: uuid("org_id").primaryKey().references(() => orgs.id),
  /** The data processing agreement: the day it was signed, who signed for each side, and where the signed copy is kept. */
  dpaSignedOn: date("dpa_signed_on"),
  dpaSignedBy: text("dpa_signed_by"),
  dpaForLonda: text("dpa_for_londa"),
  dpaKeptAt: text("dpa_kept_at"),
  /** What their board would want in the monthly pack that is missing. */
  boardAsks: text("board_asks"),
  hoursSaved: text("hours_saved"),
  wouldPay: text("would_pay"),
  /** "yes" or "no" to paying, once they have said. */
  decision: text("decision"),
  decisionNote: text("decision_note"),
  decisionOn: date("decision_on"),
  updatedAt: at("updated_at").notNull(),
  updatedByLabel: text("updated_by_label").notNull(),
});

/** The pilot's counts, worked out in the operator's own scope and kept as numbers for the platform owner. No player is in it. */
export const pilotFigures = pgTable("pilot_figures", {
  orgId: uuid("org_id").primaryKey().references(() => orgs.id),
  figures: jsonb("figures").notNull(),
  countedAt: at("counted_at").notNull(),
});

/** A column mapping kept from one operator's files, by the platform they came from, to start the next operator on that platform. Belongs to no operator. */
export const mappingTemplates = pgTable(
  "mapping_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    platformName: text("platform_name").notNull(),
    /** The name brought to one spelling, so "BetTech " and "bettech" are one platform. */
    platformKey: text("platform_key").notNull(),
    kind: text("kind").notNull(),
    mapping: jsonb("mapping").$type<Record<string, string | null>>().notNull(),
    reading: jsonb("reading").$type<Record<string, unknown>>(),
    note: text("note"),
    keptAt: at("kept_at").notNull(),
    keptByLabel: text("kept_by_label").notNull(),
  },
  (t) => [unique("mapping_templates_platform_kind").on(t.platformKey, t.kind)],
);

/** Message wording in a language other than English, typed in by the platform owner, usable once a first-language reviewer is named. Belongs to no operator. */
export const messageWordings = pgTable("message_wordings", {
  languageId: text("language_id").primaryKey(),
  /** The Keep drafts by reason (K1 to K7) and the safer-gambling message ("safer"). */
  wording: jsonb("wording").$type<Record<string, string>>().notNull(),
  reviewer: text("reviewer"),
  reviewedOn: date("reviewed_on"),
  inUse: boolean("in_use").notNull().default(false),
  updatedAt: at("updated_at").notNull(),
  updatedByLabel: text("updated_by_label").notNull(),
});

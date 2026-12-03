// Every operator-scoped table carries org_id from the first migration (Rule 10).
// No column defaults to now(): timestamps come from the one clock (lib/clock.ts).

import { bigint, bigserial, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

const at = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/** Operators. Platform-level: this is the table org_id points at. */
export const orgs = pgTable("orgs", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  province: text("province"),
  licensingBoard: text("licensing_board"),
  licenceNumber: text("licence_number"),
  /** True for a generated operator. Its screens always carry the sample ribbon. */
  isSample: boolean("is_sample").notNull().default(false),
  createdAt: at("created_at").notNull(),
});

/** Staff at an operator. One person may hold several roles. Sign-in arrives in Part B. */
export const orgMembers = pgTable(
  "org_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    displayName: text("display_name").notNull(),
    initials: text("initials").notNull(),
    roles: text("roles").array().notNull(),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("org_members_org_idx").on(t.orgId)],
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
  },
  (t) => [index("audit_log_org_at_idx").on(t.orgId, t.at)],
);

const cents = (name: string) => bigint(name, { mode: "number" });

/** A saved column mapping per operator and file kind, so week two is two clicks. */
export const importMappings = pgTable(
  "import_mappings",
  {
    orgId: uuid("org_id").notNull().references(() => orgs.id),
    kind: text("kind").notNull(),
    mapping: jsonb("mapping").$type<Record<string, string | null>>().notNull(),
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
    importId: uuid("import_id").notNull().references(() => imports.id),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.betId] }), index("bets_player_at_idx").on(t.orgId, t.playerCode, t.placedAt)],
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

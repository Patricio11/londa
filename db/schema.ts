// Every operator-scoped table carries org_id from the first migration (Rule 10).
// No column defaults to now(): timestamps come from the one clock (lib/clock.ts).

import { bigserial, boolean, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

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

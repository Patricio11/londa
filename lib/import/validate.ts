// Row validation with Zod: types, ranges, dates in order, known values. A bad row is set aside
// with a reason. It never stops the good rows and it is never silently dropped.

import { z } from "zod";
import { FIELDS, type FieldSpec, type FileKind, type Mapping } from "@/lib/import/kinds";
import { matchWord, readBool, readMoney, type Reading, readTime, type TimeLayout, wordKey, wordListFor } from "@/lib/import/read";

// Without a reading (Phase 10A.7), Londa's own formats: "All times ISO 8601 with offset", since a time
// with no offset could mean two different instants. With one, each column is read in its own layout.
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;
const MAX_CENTS = 100_000_000_00; // R 100 million: anything above is a units mistake.

const time = z
  .string()
  .regex(ISO_WITH_OFFSET, "is not an ISO 8601 time with an offset, like 2026-11-28T22:47:00+02:00")
  .transform((s) => new Date(s))
  .refine((d) => !Number.isNaN(d.getTime()), "is not a real date");

const cents = (allowZero: boolean) =>
  z
    .string()
    .regex(/^-?\d+$/, "is not a whole number of cents")
    .transform(Number)
    .refine((n) => (allowZero ? n >= 0 : n > 0), allowZero ? "is below zero" : "is not above zero")
    .refine((n) => n <= MAX_CENTS, "is too large to be cents");

// Rounds of a game: a whole number, zero or more.
const count = z
  .string()
  .regex(/^\d+$/, "is not a whole number")
  .transform(Number)
  .refine((n) => n <= 10_000_000, "is too large to be a count of rounds");

const bool = z
  .string()
  .transform((s) => s.toLowerCase())
  .refine((s) => s === "true" || s === "false", 'is not "true" or "false"')
  .transform((s) => s === "true");

function schemaFor(field: FieldSpec): z.ZodType<unknown, string> {
  switch (field.type) {
    case "time":
      return time;
    case "cents":
      return cents(field.allowZero ?? false);
    case "bool":
      return bool;
    case "count":
      return count;
    case "enum": {
      const values = field.values ?? [];
      return z.string().refine((s) => values.includes(s), `is not one of: ${values.join(", ")}`);
    }
    case "text":
      return z.string().max(200, "is longer than 200 characters");
  }
}

const SCHEMAS = Object.fromEntries(
  Object.entries(FIELDS).map(([kind, fields]) => [kind, fields.map((field) => ({ field, schema: schemaFor(field) }))]),
) as Record<FileKind, Array<{ field: FieldSpec; schema: z.ZodType<unknown, string> }>>;

export type Row = Record<string, string | number | boolean | Date | null>;
export type RowResult = { ok: true; row: Row } | { ok: false; reason: string; unknown?: { field: string; value: string } };

/** What a value should have looked like, in the layout chosen for its column. */
const LAYOUT_PHRASE: Record<TimeLayout, string> = {
  iso: "an ISO 8601 time with an offset, like 2026-11-28T22:47:00+02:00",
  ymd: "a year-first time, like 2026-11-28 22:47",
  dmy: "a day-first time, like 28/11/2026 22:47",
  mdy: "a month-first time, like 11/28/2026 22:47",
  epoch_s: "a count of seconds since 1970 between 2000 and 2100",
  epoch_ms: "a count of milliseconds since 1970 between 2000 and 2100",
  excel: "an Excel day number between 2000 and 2100",
};

type Read = { ok: true; value: Row[string] } | { ok: false; reason: string; unknown?: { field: string; value: string } };

/**
 * One value read the way the operator's file writes it (Phase 10A.7): its time layout and zone,
 * rand or cents, its own words for yes and no and for Londa's values.
 */
function readValue(kind: FileKind, field: FieldSpec, raw: string, reading: Reading): Read {
  const quoted = `"${raw.slice(0, 40)}"`;
  switch (field.type) {
    case "time": {
      const layout = reading.time?.[field.name] ?? "iso";
      const t = readTime(raw, layout, reading.zone);
      return t ? { ok: true, value: t } : { ok: false, reason: `${field.label} is not ${LAYOUT_PHRASE[layout]}: ${quoted}` };
    }
    case "cents": {
      const unit = reading.money?.[field.name] ?? "cents";
      const cents = readMoney(raw, unit);
      if (cents === null) return { ok: false, reason: `${field.label} is not ${unit === "rands" ? "an amount in rand, like 150.00" : "a whole number of cents"}: ${quoted}` };
      if (field.allowZero ? cents < 0 : cents <= 0) return { ok: false, reason: `${field.label} ${field.allowZero ? "is below zero" : "is not above zero"}: ${quoted}` };
      if (cents > MAX_CENTS) return { ok: false, reason: `${field.label} is too large to be an amount: ${quoted}` };
      return { ok: true, value: cents };
    }
    case "count": {
      const clean = raw.replace(/[\s,]/g, "").replace(/\.0+$/, "");
      if (!/^\d+$/.test(clean) || Number(clean) > 10_000_000) return { ok: false, reason: `${field.label} is not a whole number: ${quoted}` };
      return { ok: true, value: Number(clean) };
    }
    case "bool": {
      const words = reading.values?.[field.name];
      if (words?.[wordKey(raw)] === "") return { ok: false, reason: `${field.label} ${quoted} was chosen to be set aside` };
      const b = readBool(raw, words);
      return b === null ? { ok: false, reason: `${field.label} is not yes or no: ${quoted}`, unknown: { field: field.name, value: raw } } : { ok: true, value: b };
    }
    case "enum": {
      const values = field.values ?? [];
      const chosen = reading.values?.[field.name]?.[wordKey(raw)];
      if (chosen === "") return { ok: false, reason: `${field.label} ${quoted} was chosen to be set aside` };
      const value = chosen !== undefined && values.includes(chosen) ? chosen : matchWord(raw, values, wordListFor(kind, field.name));
      return value === null
        ? { ok: false, reason: `${field.label} is not one of: ${values.join(", ")}: ${quoted}`, unknown: { field: field.name, value: raw } }
        : { ok: true, value };
    }
    case "text":
      return raw.length > 200 ? { ok: false, reason: `${field.label} is longer than 200 characters` } : { ok: true, value: raw };
  }
}

/** Pairs of times that must be in order: the second may not come before the first. */
const IN_ORDER: Record<FileKind, Array<[string, string]>> = {
  players: [["registered_at", "opt_in_at"], ["exclusion_requested_at", "exclusion_applied_at"], ["exclusion_applied_at", "exclusion_ends_at"]],
  deposits: [],
  withdrawals: [["requested_at", "completed_at"]],
  bets: [["placed_at", "settled_at"]],
  games: [],
  sessions: [["started_at", "ended_at"]],
  bonuses: [["granted_at", "wagering_met_at"]],
  limits: [],
  sends: [],
};

const DAY_MS = 86_400_000;
const EARLIEST = Date.UTC(2000, 0, 1);

/** Times that may lie in the future: an exclusion or a break ends later than today. */
const MAY_BE_FUTURE = new Set(["exclusion_ends_at", "break_until"]);

/** Without a reading, values must be in Londa's own formats, as before Phase 10A.7. */
export function validateRow(kind: FileKind, record: Record<string, string>, mapping: Mapping, now: Date, reading?: Reading | null): RowResult {
  const row: Row = {};
  for (const { field, schema } of SCHEMAS[kind]) {
    const column = mapping[field.name];
    const raw = column ? (record[column] ?? "").trim() : "";
    if (raw === "") {
      if (field.required) return { ok: false, reason: `${field.label} is empty` };
      row[field.name] = null;
      continue;
    }
    let value: Row[string];
    if (reading) {
      const read = readValue(kind, field, raw, reading);
      if (!read.ok) return read;
      value = read.value;
    } else {
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        return { ok: false, reason: `${field.label} ${parsed.error.issues[0]?.message ?? "is not valid"}: "${raw.slice(0, 40)}"` };
      }
      value = parsed.data as Row[string];
    }
    if (value instanceof Date) {
      if (value.getTime() < EARLIEST) return { ok: false, reason: `${field.label} is before the year 2000` };
      // A day's grace for clocks that disagree. Beyond that, a past event dated in the future is wrong.
      if (!MAY_BE_FUTURE.has(field.name) && value.getTime() > now.getTime() + DAY_MS) {
        return { ok: false, reason: `${field.label} is in the future` };
      }
    }
    row[field.name] = value;
  }

  for (const [first, second] of IN_ORDER[kind]) {
    const a = row[first];
    const b = row[second];
    if (a instanceof Date && b instanceof Date && b.getTime() < a.getTime()) {
      const label = (name: string) => FIELDS[kind].find((f) => f.name === name)?.label ?? name;
      return { ok: false, reason: `${label(second)} is before ${label(first)}` };
    }
  }

  if (kind === "players") {
    if (row.marketing_opt_in === true && row.opt_in_channel === "none") {
      return { ok: false, reason: "Marketing opt-in is true but the opt-in channel is none" };
    }
    if (row.self_excluded === true && row.exclusion_requested_at === null) {
      return { ok: false, reason: "Self-excluded is true but there is no date the exclusion was requested" };
    }
  }
  if (kind === "sessions") {
    const hours = ((row.ended_at as Date).getTime() - (row.started_at as Date).getTime()) / 3_600_000;
    // A session that ran for more than a day is two sessions run together, or a clock gone wrong.
    if (hours > 24) return { ok: false, reason: "The session ran for more than 24 hours" };
    if (typeof row.max_stake_cents === "number" && typeof row.staked_cents === "number" && row.max_stake_cents > row.staked_cents) {
      return { ok: false, reason: "The largest stake is more than everything staked in the session" };
    }
    if (typeof row.bonus_staked_cents === "number" && typeof row.staked_cents === "number" && row.bonus_staked_cents > row.staked_cents) {
      return { ok: false, reason: "More was staked from a bonus than was staked in all" };
    }
  }
  if (kind === "withdrawals" && row.status === "pending" && row.completed_at !== null) {
    return { ok: false, reason: "Status is pending but the withdrawal has a completed time" };
  }
  return { ok: true, row };
}

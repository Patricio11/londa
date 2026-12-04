// Row validation with Zod: types, ranges, dates in order, known values. A bad row is set aside
// with a reason. It never stops the good rows and it is never silently dropped.

import { z } from "zod";
import { FIELDS, type FieldSpec, type FileKind, type Mapping } from "@/lib/import/kinds";

// "All times ISO 8601 with offset." A time with no offset could mean two different instants.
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
export type RowResult = { ok: true; row: Row } | { ok: false; reason: string };

/** Pairs of times that must be in order: the second may not come before the first. */
const IN_ORDER: Record<FileKind, Array<[string, string]>> = {
  players: [["registered_at", "opt_in_at"], ["exclusion_requested_at", "exclusion_applied_at"], ["exclusion_applied_at", "exclusion_ends_at"]],
  deposits: [],
  withdrawals: [["requested_at", "completed_at"]],
  bets: [["placed_at", "settled_at"]],
  bonuses: [["granted_at", "wagering_met_at"]],
  limits: [],
  sends: [],
};

const DAY_MS = 86_400_000;
const EARLIEST = Date.UTC(2000, 0, 1);

/** Times that may lie in the future: an exclusion or a break ends later than today. */
const MAY_BE_FUTURE = new Set(["exclusion_ends_at", "break_until"]);

export function validateRow(kind: FileKind, record: Record<string, string>, mapping: Mapping, now: Date): RowResult {
  const row: Row = {};
  for (const { field, schema } of SCHEMAS[kind]) {
    const column = mapping[field.name];
    const raw = column ? (record[column] ?? "").trim() : "";
    if (raw === "") {
      if (field.required) return { ok: false, reason: `${field.label} is empty` };
      row[field.name] = null;
      continue;
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, reason: `${field.label} ${parsed.error.issues[0]?.message ?? "is not valid"}: "${raw.slice(0, 40)}"` };
    }
    const value = parsed.data as Row[string];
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
  if (kind === "withdrawals" && row.status === "pending" && row.completed_at !== null) {
    return { ok: false, reason: "Status is pending but the withdrawal has a completed time" };
  }
  return { ok: true, row };
}

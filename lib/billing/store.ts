// What Londa holds about its own billing (ROADMAP.md Phase 15): its own details, the plans, where
// each operator stands, and the active players counted month by month. The platform owner writes;
// an operator reads its own row. The database holds that line itself (migration 0023).

import { sql } from "@/db/client";
import type { LondaConfig, Plan, Stage, Standing } from "@/lib/billing/words";

// ---- Londa's own details -----------------------------------------------------------------------

interface ConfigRow {
  details: Record<string, string>; pilot_days: number; terms_days: number | null; vat_bp: number; plans_shown: boolean; updated_at: string; updated_by_label: string;
}

export const DEFAULT_PILOT_DAYS = 60;
export const DEFAULT_VAT_BP = 1500;

/** Londa's details as the owner filled them in, or empty with the defaults. Writes nothing. */
export async function getConfig(): Promise<LondaConfig> {
  const [row] = await sql<ConfigRow[]>`select * from platform_config where id = 'londa'`;
  if (!row) return { details: {}, pilotDays: DEFAULT_PILOT_DAYS, termsDays: null, vatBp: DEFAULT_VAT_BP, plansShown: false, updatedAt: null, updatedBy: null };
  return { details: row.details, pilotDays: row.pilot_days, termsDays: row.terms_days, vatBp: row.vat_bp, plansShown: row.plans_shown, updatedAt: new Date(row.updated_at), updatedBy: row.updated_by_label };
}

export async function saveConfig(o: { details: Record<string, string>; pilotDays: number; termsDays: number | null; vatBp: number; by: string; now: Date }): Promise<void> {
  await sql`
    insert into platform_config (id, details, pilot_days, terms_days, vat_bp, updated_at, updated_by_label)
    values ('londa', ${JSON.stringify(o.details)}::jsonb, ${o.pilotDays}, ${o.termsDays}, ${o.vatBp}, ${o.now.toISOString()}::timestamptz, ${o.by})
    on conflict (id) do update set details = excluded.details, pilot_days = excluded.pilot_days, terms_days = excluded.terms_days, vat_bp = excluded.vat_bp,
      updated_at = excluded.updated_at, updated_by_label = excluded.updated_by_label`;
}

export async function setPlansShown(shown: boolean, by: string, now: Date): Promise<void> {
  await sql`
    insert into platform_config (id, plans_shown, updated_at, updated_by_label) values ('londa', ${shown}, ${now.toISOString()}::timestamptz, ${by})
    on conflict (id) do update set plans_shown = excluded.plans_shown, updated_at = excluded.updated_at, updated_by_label = excluded.updated_by_label`;
}

// ---- Plans -------------------------------------------------------------------------------------

interface PlanRow {
  id: string; name: string; min_players: number; max_players: number | null; monthly_cents: string | number; status: Plan["status"];
}
const toPlan = (r: PlanRow): Plan => ({ id: r.id, name: r.name, minPlayers: r.min_players, maxPlayers: r.max_players, monthlyCents: Number(r.monthly_cents), status: r.status });

export async function listPlans(): Promise<Plan[]> {
  return (await sql<PlanRow[]>`select * from plans order by min_players, name`).map(toPlan);
}

export async function getPlan(id: string): Promise<Plan | null> {
  const [row] = await sql<PlanRow[]>`select * from plans where id = ${id}`;
  return row ? toPlan(row) : null;
}

export async function savePlan(o: { id: string | null; name: string; minPlayers: number; maxPlayers: number | null; monthlyCents: number; status: Plan["status"]; by: string; now: Date }): Promise<string> {
  const at = o.now.toISOString();
  if (o.id) {
    await sql`update plans set name = ${o.name}, min_players = ${o.minPlayers}, max_players = ${o.maxPlayers}, monthly_cents = ${o.monthlyCents}, status = ${o.status},
      updated_at = ${at}::timestamptz, updated_by_label = ${o.by} where id = ${o.id}`;
    return o.id;
  }
  const [made] = await sql<Array<{ id: string }>>`
    insert into plans (name, min_players, max_players, monthly_cents, status, updated_at, updated_by_label)
    values (${o.name}, ${o.minPlayers}, ${o.maxPlayers}, ${o.monthlyCents}, ${o.status}, ${at}::timestamptz, ${o.by}) returning id`;
  return made!.id;
}

// ---- Where an operator stands ------------------------------------------------------------------

interface StandingRow {
  org_id: string; stage: Stage; pilot_started_at: string | null; pilot_ends_at: string | null; pilot_reminded: number | null; plan_id: string | null;
  monthly_cents: string | number | null; discount_percent: number | null; discount_until: string | null; setup_fee_cents: string | number | null; paying_since: string | null;
  read_only_at: string | null; read_only_reason: string | null; stage_before: string | null; buyer: Record<string, string>; changed_at: string; changed_by_label: string;
}
const date = (v: string | null) => (v ? new Date(v) : null);
const num = (v: string | number | null) => (v === null ? null : Number(v));
const toStanding = (r: StandingRow): Standing => ({
  stage: r.stage, pilotStartedAt: date(r.pilot_started_at), pilotEndsAt: date(r.pilot_ends_at), pilotReminded: r.pilot_reminded, planId: r.plan_id,
  monthlyCents: num(r.monthly_cents), discountPercent: r.discount_percent, discountUntil: r.discount_until, setupFeeCents: num(r.setup_fee_cents), payingSince: date(r.paying_since),
  readOnlyAt: date(r.read_only_at), readOnlyReason: r.read_only_reason, stageBefore: r.stage_before, buyer: r.buyer, changedAt: new Date(r.changed_at), changedBy: r.changed_by_label,
});

/** Null: no terms have been set, and the operator works in full. */
export async function getStanding(orgId: string): Promise<Standing | null> {
  const [row] = await sql<StandingRow[]>`select * from billing where org_id = ${orgId}`;
  return row ? toStanding(row) : null;
}

/** Every operator's standing, by operator id. For the platform owner. */
export async function allStandings(): Promise<Map<string, Standing>> {
  const rows = await sql<StandingRow[]>`select * from billing`;
  return new Map(rows.map((r) => [r.org_id, toStanding(r)]));
}

interface Stamp {
  by: string;
  now: Date;
}

export async function startPilot(orgId: string, o: Stamp & { startsAt: Date; endsAt: Date }): Promise<void> {
  const at = o.now.toISOString();
  await sql`
    insert into billing (org_id, stage, pilot_started_at, pilot_ends_at, changed_at, changed_by_label)
    values (${orgId}, 'pilot', ${o.startsAt.toISOString()}::timestamptz, ${o.endsAt.toISOString()}::timestamptz, ${at}::timestamptz, ${o.by})
    on conflict (org_id) do update set stage = 'pilot', pilot_started_at = excluded.pilot_started_at, pilot_ends_at = excluded.pilot_ends_at, pilot_reminded = null,
      read_only_at = null, read_only_reason = null, stage_before = null, changed_at = excluded.changed_at, changed_by_label = excluded.changed_by_label`;
}

/** A new last day for the pilot. An operator that had become read-only when it ended is on the pilot again. */
export async function movePilotEnd(orgId: string, o: Stamp & { endsAt: Date }): Promise<void> {
  await sql`
    update billing set stage = 'pilot', pilot_ends_at = ${o.endsAt.toISOString()}::timestamptz, pilot_reminded = null, read_only_at = null, read_only_reason = null, stage_before = null,
      changed_at = ${o.now.toISOString()}::timestamptz, changed_by_label = ${o.by} where org_id = ${orgId}`;
}

export async function setPaying(orgId: string, o: Stamp & { planId: string | null; monthlyCents: number; discountPercent: number | null; discountUntil: string | null; setupFeeCents: number | null }): Promise<void> {
  const at = o.now.toISOString();
  await sql`
    insert into billing (org_id, stage, plan_id, monthly_cents, discount_percent, discount_until, setup_fee_cents, paying_since, changed_at, changed_by_label)
    values (${orgId}, 'paying', ${o.planId}, ${o.monthlyCents}, ${o.discountPercent}, ${o.discountUntil}, ${o.setupFeeCents}, ${at}::timestamptz, ${at}::timestamptz, ${o.by})
    on conflict (org_id) do update set stage = 'paying', plan_id = excluded.plan_id, monthly_cents = excluded.monthly_cents, discount_percent = excluded.discount_percent,
      discount_until = excluded.discount_until, setup_fee_cents = excluded.setup_fee_cents, paying_since = coalesce(billing.paying_since, excluded.paying_since),
      read_only_at = null, read_only_reason = null, stage_before = null, changed_at = excluded.changed_at, changed_by_label = excluded.changed_by_label`;
}

export async function setReadOnly(orgId: string, o: Stamp & { reason: string }): Promise<void> {
  const at = o.now.toISOString();
  await sql`
    insert into billing (org_id, stage, read_only_at, read_only_reason, changed_at, changed_by_label)
    values (${orgId}, 'read_only', ${at}::timestamptz, ${o.reason}, ${at}::timestamptz, ${o.by})
    on conflict (org_id) do update set stage_before = billing.stage, stage = 'read_only', read_only_at = excluded.read_only_at, read_only_reason = excluded.read_only_reason,
      changed_at = excluded.changed_at, changed_by_label = excluded.changed_by_label`;
}

/** Back to work in full: to paying when terms are agreed, and otherwise with no terms set. */
export async function restore(orgId: string, o: Stamp): Promise<"paying" | "none"> {
  const at = o.now.toISOString();
  const paying = await sql`
    update billing set stage = 'paying', read_only_at = null, read_only_reason = null, stage_before = null, changed_at = ${at}::timestamptz, changed_by_label = ${o.by}
    where org_id = ${orgId} and stage = 'read_only' and monthly_cents is not null returning org_id`;
  if (paying.length > 0) return "paying";
  // No terms: the row goes, and with it the hold. What was agreed about who is invoiced is kept on the invoices themselves.
  await sql`delete from billing where org_id = ${orgId} and stage = 'read_only'`;
  return "none";
}

export async function saveBuyer(orgId: string, o: Stamp & { buyer: Record<string, string> }): Promise<boolean> {
  const done = await sql`update billing set buyer = ${JSON.stringify(o.buyer)}::jsonb, changed_at = ${o.now.toISOString()}::timestamptz, changed_by_label = ${o.by} where org_id = ${orgId} returning org_id`;
  return done.length > 0;
}

/**
 * The one change made without the owner: a pilot whose last day is over becomes read-only. The
 * database does it, through a function that can do nothing else. True for the one caller who did.
 */
export async function endPilotIfOver(orgId: string, now: Date): Promise<boolean> {
  const [row] = await sql<Array<{ done: boolean }>>`select londa_pilot_end(${orgId}::uuid, ${now.toISOString()}::timestamptz) as done`;
  return row?.done === true;
}

/** True for the one caller who may write the reminder at this many days to go. */
export async function claimPilotReminder(orgId: string, days: number): Promise<boolean> {
  const [row] = await sql<Array<{ done: boolean }>>`select londa_pilot_reminded(${orgId}::uuid, ${days}) as done`;
  return row?.done === true;
}

// ---- Active players ----------------------------------------------------------------------------

export interface UsageMonth {
  month: string;
  activePlayers: number;
  countedAt: Date;
}

export async function listUsage(orgId: string, limit = 6): Promise<UsageMonth[]> {
  const rows = await sql<Array<{ month: string; active_players: number; counted_at: string }>>`
    select month, active_players, counted_at from usage_months where org_id = ${orgId} order by month desc limit ${limit}`;
  return rows.map((r) => ({ month: r.month, activePlayers: r.active_players, countedAt: new Date(r.counted_at) }));
}

/** The newest three months counted for every operator, by operator id. For the platform owner. */
export async function allUsage(): Promise<Map<string, UsageMonth[]>> {
  const rows = await sql<Array<{ org_id: string; month: string; active_players: number; counted_at: string }>>`
    select org_id, month, active_players, counted_at from (
      select *, row_number() over (partition by org_id order by month desc) as n from usage_months
    ) u where n <= 3 order by org_id, month desc`;
  const out = new Map<string, UsageMonth[]>();
  for (const r of rows) out.set(r.org_id, [...(out.get(r.org_id) ?? []), { month: r.month, activePlayers: r.active_players, countedAt: new Date(r.counted_at) }]);
  return out;
}

// The platform's own figures (Phase 12A): what the platform owner needs to see across every
// operator. Counts and dates only. No player's record is read here: the counts of an operator's
// own tables come from one database function that answers with numbers and nothing else
// (migration 0020), and only to a platform owner.

import { sql } from "@/db/client";
import { listOperators, type OperatorRow } from "@/lib/platform/operators";
import { openSupportEverywhere, type SupportRecord } from "@/lib/support/support";

/** The days the "lately" figures look back over. */
export const LATELY_DAYS = 30;

export interface OperatorFigures {
  op: OperatorRow;
  players: number;
  rawRows: number;
  imports: number;
  importsLately: number;
  lastImport: Date | null;
  dataTo: Date | null;
  /** The newest week that has lists, and when it was scored. */
  week: string | null;
  scoredAt: Date | null;
  keep: number;
  protect: number;
  locked: number;
  lists: number;
  packsSigned: number;
  jobsFailed: number;
  jobsOpen: number;
  /** From the operator's audit log, over the last LATELY_DAYS days. */
  signIns: number;
  lastSignIn: Date | null;
  playerPages: number;
  listsExported: number;
  requestsWaiting: number;
  retentionWaiting: number;
  /** Connectors switched on, and how many of those cannot be read or have files missing that were due. */
  connectorsOn: number;
  connectorsInTrouble: number;
}

export interface Waiting {
  licenceChecks: number;
  requests: number;
  retentionReports: number;
  breachesOpen: number;
  jobsFailed: number;
  emailsKept: number;
  emailsFailed: number;
  connectors: number;
}

export interface PlatformFigures {
  operators: OperatorFigures[];
  byStatus: Record<string, number>;
  staff: number;
  people: number;
  totals: { players: number; rawRows: number; signIns: number; importsLately: number; keep: number; protect: number; locked: number };
  waiting: Waiting;
  support: SupportRecord[];
}

interface CountRow {
  op_id: string; n_players: string; n_raw: string; n_imports: string; n_imports_since: string; last_import: Date | null; data_to: Date | null;
  n_keep: string; n_protect: string; n_locked: string; n_lists: string; n_packs_signed: string; n_jobs_failed: string; n_jobs_open: string;
}

const n = (v: string | number | null | undefined): number => Number(v ?? 0);
const when = (v: Date | string | null): Date | null => (v ? new Date(v) : null);

export async function platformFigures(now: Date): Promise<PlatformFigures> {
  const since = new Date(now.getTime() - LATELY_DAYS * 86_400_000).toISOString();
  const [operators, counts, weeks, usage, requests, retention, breaches, emails, people, support, connectors] = await Promise.all([
    listOperators(),
    sql<CountRow[]>`select * from londa_platform_figures(${since}::timestamptz)`,
    sql<Array<{ org_id: string; week_id: string; ran_at: Date }>>`
      select distinct on (org_id) org_id, week_id, ran_at from runs order by org_id, as_of desc`,
    sql<Array<{ org_id: string; action: string; n: string; last: Date }>>`
      select org_id, action, count(*) as n, max(at) as last from audit_log
      where at >= ${since}::timestamptz and action in ('auth.signed_in', 'player.opened', 'list.exported')
      group by org_id, action`,
    sql<Array<{ org_id: string; n: string }>>`select org_id, count(*) as n from platform_requests where status = 'pending' group by org_id`,
    sql<Array<{ org_id: string; n: string }>>`select org_id, count(*) as n from retention_reports where status = 'waiting' group by org_id`,
    sql<Array<{ n: string }>>`select count(*) as n from breaches where status <> 'closed'`,
    sql<Array<{ status: string; n: string }>>`select status, count(*) as n from email_log where created_at >= ${since}::timestamptz group by status`,
    sql<Array<{ n: string }>>`
      select count(distinct m.user_id) as n from org_members m where m.removed_at is null and m.user_id is not null`,
    openSupportEverywhere(),
    sql<Array<{ org_id: string; n_on: string; n_trouble: string }>>`
      select org_id, count(*) filter (where "on") as n_on, count(*) filter (where "on" and (failing_since is not null or cardinality(missing) > 0)) as n_trouble
      from connectors where removed_at is null group by org_id`,
  ]);
  const countOf = new Map(counts.map((c) => [c.op_id, c]));
  const weekOf = new Map(weeks.map((w) => [w.org_id, w]));
  const used = (orgId: string, action: string) => usage.find((u) => u.org_id === orgId && u.action === action);
  const waitingOf = (rows: Array<{ org_id: string; n: string }>, orgId: string) => n(rows.find((r) => r.org_id === orgId)?.n);

  const rows: OperatorFigures[] = operators.map((op) => {
    const c = countOf.get(op.id);
    const w = weekOf.get(op.id);
    const signedIn = used(op.id, "auth.signed_in");
    return {
      op,
      players: n(c?.n_players), rawRows: n(c?.n_raw), imports: n(c?.n_imports), importsLately: n(c?.n_imports_since),
      lastImport: when(c?.last_import ?? null), dataTo: when(c?.data_to ?? null),
      week: w?.week_id ?? null, scoredAt: when(w?.ran_at ?? null),
      keep: n(c?.n_keep), protect: n(c?.n_protect), locked: n(c?.n_locked), lists: n(c?.n_lists), packsSigned: n(c?.n_packs_signed),
      jobsFailed: n(c?.n_jobs_failed), jobsOpen: n(c?.n_jobs_open),
      signIns: n(signedIn?.n), lastSignIn: when(signedIn?.last ?? null),
      playerPages: n(used(op.id, "player.opened")?.n), listsExported: n(used(op.id, "list.exported")?.n),
      requestsWaiting: waitingOf(requests, op.id), retentionWaiting: waitingOf(retention, op.id),
      connectorsOn: n(connectors.find((c) => c.org_id === op.id)?.n_on), connectorsInTrouble: n(connectors.find((c) => c.org_id === op.id)?.n_trouble),
    };
  });

  const byStatus: Record<string, number> = {};
  for (const r of rows) byStatus[r.op.status] = (byStatus[r.op.status] ?? 0) + 1;
  const sum = (pick: (r: OperatorFigures) => number) => rows.reduce((t, r) => t + pick(r), 0);
  const emailOf = (status: string) => n(emails.find((e) => e.status === status)?.n);
  return {
    operators: rows,
    byStatus,
    staff: sum((r) => r.op.staff),
    people: n(people[0]?.n),
    totals: { players: sum((r) => r.players), rawRows: sum((r) => r.rawRows), signIns: sum((r) => r.signIns), importsLately: sum((r) => r.importsLately), keep: sum((r) => r.keep), protect: sum((r) => r.protect), locked: sum((r) => r.locked) },
    waiting: {
      licenceChecks: byStatus.pending ?? 0,
      requests: sum((r) => r.requestsWaiting),
      retentionReports: sum((r) => r.retentionWaiting),
      breachesOpen: n(breaches[0]?.n),
      jobsFailed: sum((r) => r.jobsFailed),
      emailsKept: emailOf("kept"),
      emailsFailed: emailOf("failed"),
      connectors: sum((r) => r.connectorsInTrouble),
    },
    support,
  };
}

export interface WorkRow {
  id: string;
  orgId: string;
  kind: string;
  status: string;
  step: string | null;
  done: number | null;
  total: number | null;
  error: string | null;
  by: string;
  attempts: number;
  createdAt: Date;
  finishedAt: Date | null;
}

export const WORK_KIND: Record<string, string> = {
  "import.check": "Reading a file",
  "import.commit": "Writing a file's rows",
  "model.update": "Bringing the player model up to date",
  "week.score": "Scoring a week",
  "retention.prune": "Deleting rows past the retention period",
  "org.exit": "An operator's exit",
  "connector.look": "A connector's look",
};
export const WORK_STATUS: Record<string, string> = { queued: "Waiting", running: "Under way", done: "Done", failed: "Failed" };

/** Background work everywhere: all that is waiting or under way, and everything from the last `days` days. */
export async function platformWork(now: Date, days = 14): Promise<WorkRow[]> {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const rows = await sql<Array<{ id: string; op_id: string; kind: string; status: string; step: string | null; done: number | null; total: number | null; error: string | null; by_label: string; attempts: number; created_at: Date; finished_at: Date | null }>>`
    select * from londa_platform_work(${since}::timestamptz)`;
  return rows
    .map((r) => ({ id: r.id, orgId: r.op_id, kind: r.kind, status: r.status, step: r.step, done: r.done, total: r.total, error: r.error, by: r.by_label, attempts: r.attempts, createdAt: new Date(r.created_at), finishedAt: when(r.finished_at) }))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export interface Person {
  userId: string;
  name: string;
  email: string;
  twoFactor: boolean;
  /** Where they are staff, with their roles there. */
  at: Array<{ orgId: string; orgName: string; kind: string; roles: string[] }>;
  sessions: number;
  lastSeen: Date | null;
  /** Wrong passwords in the last fifteen minutes that still count. Five hold the sign-in. */
  wrongTries: number;
}

/** Everyone with a sign-in, across every operator and Londa's own side. Staff, never players. */
export async function listPeople(now: Date, query = ""): Promise<Person[]> {
  const like = `%${query.trim().toLowerCase().replace(/[%_\\]/g, "\\$&")}%`;
  const recent = new Date(now.getTime() - 15 * 60_000).toISOString();
  const rows = await sql<Array<{ id: string; name: string; email: string; two_factor: boolean | null; at: unknown; sessions: string; last_seen: Date | null; wrong: string }>>`
    select u.id, u.name, u.email, u.two_factor_enabled as two_factor,
      coalesce((select jsonb_agg(jsonb_build_object('orgId', o.id, 'orgName', o.name, 'kind', o.kind, 'roles', m.roles) order by o.kind, o.name)
                from org_members m join orgs o on o.id = m.org_id where m.user_id = u.id and m.removed_at is null), '[]'::jsonb) as at,
      (select count(*) from auth_sessions s where s.user_id = u.id and s.expires_at > ${now.toISOString()}::timestamptz) as sessions,
      (select max(s.updated_at) from auth_sessions s where s.user_id = u.id) as last_seen,
      (select count(*) from sign_in_attempts a where a.kind = 'password' and a.email = lower(u.email) and not a.ok and a.cleared_at is null and a.at >= ${recent}::timestamptz) as wrong
    from users u
    where lower(u.email) like ${like} or lower(u.name) like ${like}
    order by u.name
    limit 200`;
  return rows.map((r) => ({
    userId: r.id, name: r.name, email: r.email, twoFactor: Boolean(r.two_factor),
    at: (typeof r.at === "string" ? JSON.parse(r.at) : r.at) as Person["at"],
    sessions: n(r.sessions), lastSeen: when(r.last_seen), wrongTries: n(r.wrong),
  }));
}

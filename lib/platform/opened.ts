import { sql } from "@/db/client";
import { getClock } from "@/lib/clock";
import { logBoth } from "@/lib/platform/owner";
import type { Session } from "@/lib/session";

/**
 * Opening an operator's record is written down: in the operator's own audit log, so it sees who at
 * Londa looked, and in Londa's. Once a day for each person and operator, so a reload adds nothing.
 * The list of operators is not written down: it shows names and status only.
 */
export async function noteOperatorOpened(session: Session, op: { id: string; name: string }): Promise<void> {
  const day = new Date(getClock().now().getTime() - 86_400_000).toISOString();
  const [seen] = await sql<Array<{ id: number }>>`
    select id from audit_log where org_id = ${op.id} and action = 'operator.opened' and actor_member_id = ${session.member.id} and at > ${day}::timestamptz limit 1`;
  if (seen) return;
  await logBoth(session, op.id, "operator.opened", "Opened the operator's record in the platform console: licence, staff, retention, support access.", { type: "operator", id: op.name });
}

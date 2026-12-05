// The connectors' clockwork. Once a minute the worker asks two things of every connector that is
// switched on: is it time to look, and has a due time passed with files still missing. A look is
// handed to the queue like any other background work. A missing file is said once for each due
// time: in the operator's audit log, by email to its admins, and on the platform owner's overview.

import { atGate, inOrg } from "@/db/context";
import { sql } from "@/db/client";
import { logAccess } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { actorOf, peek } from "@/lib/connectors/look";
import { tellAdmins } from "@/lib/connectors/notify";
import { dueMoments, kindsWords, nextLook } from "@/lib/connectors/schedule";
import { claimLook, isReady, kindsArrivedSince, listConnectors, recordDue, type Connector } from "@/lib/connectors/store";
import { formatDateTime } from "@/lib/format";
import { requestLook } from "@/lib/jobs/request";

export const LONDA = { id: null, displayName: "Londa" } as const;

/** Judges the newest due time once, and keeps what is still missing up to date as late files come in. */
export async function judgeDue(c: Connector, now: Date): Promise<string[] | null> {
  const due = c.schedule.due;
  if (!due) return null;
  const moments = dueMoments(due, now);
  if (!moments) return null;
  // Due times from before the connector was switched on, or before its schedule was last changed, are not judged.
  const fresh = c.dueChecked !== null && moments.last > c.dueChecked;
  if (!fresh && c.missing.length === 0) return null;
  const arrived = await kindsArrivedSince(c.orgId, moments.previous, due.kinds);
  const missing = (fresh ? due.kinds : c.missing).filter((k) => !arrived.includes(k));
  if (!fresh) {
    if (missing.length !== c.missing.length) await recordDue(c.orgId, c.id, c.dueChecked ?? moments.last, missing);
    return null;
  }
  await recordDue(c.orgId, c.id, moments.last, missing);
  if (missing.length === 0) return [];
  const what = kindsWords(missing);
  await logAccess({
    orgId: c.orgId, actor: actorOf(c).member, action: "connector.files_missing", subject: { type: "connector", id: c.name },
    reason: `Due by ${formatDateTime(moments.last)} and not arrived: ${what}.`, meta: { connector: c.id, missing, due: moments.last.toISOString() },
  });
  await tellAdmins(c.orgId, `Files that were due have not arrived: connector ${c.name}`, [
    `These were due by ${formatDateTime(moments.last)} and have not been imported: ${what}.`,
    c.lastLookOk === false ? `Londa could not read the connector at its last look: ${c.lastLookMessage}` : "Londa looked and they were not there. Check that your system sent them.",
    "Until they arrive, the lists are worked out from the files Londa already has.",
  ]);
  return missing;
}

export interface Ticked {
  looks: number;
  missing: number;
}

/** One pass over every operator's connectors. Safe to run from several workers at once, and as often as wanted. */
export async function connectorsTick(now: Date = getClock().now()): Promise<Ticked> {
  const orgs = await atGate(() => sql<Array<{ id: string }>>`select id from orgs where kind = 'operator' and status = 'active'`);
  const out: Ticked = { looks: 0, missing: 0 };
  for (const org of orgs) {
    await inOrg(org.id, async () => {
      // A read-only operator takes nothing new in: its connectors are not looked at, and no file is called missing.
      const [held] = await sql<Array<{ on: boolean }>>`select londa_is_read_only(${org.id}::uuid) as on`;
      if (held?.on) return;
      for (const c of await listConnectors(org.id)) {
        if (!c.on || !isReady(c)) continue;
        if ((!c.nextLookAt || c.nextLookAt <= now) && (await claimLook(org.id, c.id, now, nextLook(c.kind, c.schedule, now)))) {
          // Most looks find nothing. Only one with files to read becomes a piece of background work.
          if (!(await peek(c))) await requestLook({ orgId: org.id, member: LONDA }, c.id, false);
          out.looks += 1;
        }
        const missing = await judgeDue(c, now);
        if (missing && missing.length > 0) out.missing += 1;
      }
    });
  }
  return out;
}

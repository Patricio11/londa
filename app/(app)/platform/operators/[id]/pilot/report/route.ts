// The pilot report as a Markdown file (ROADMAP.md Phase 13). Counts and the operator's own
// answers, for the platform owner. It names no player, so it is not a door. Taking it is written
// in Londa's audit log and in the operator's.

import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { canHere } from "@/lib/guard/roles";
import { loadPilot, reportOf } from "@/lib/pilot/load";
import { getOperator } from "@/lib/platform/operators";
import { getSession } from "@/lib/session";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await getSession();
  if (!session) return plain("Not signed in.", 401);
  if (session.demo || !canHere(session.member.roles, "platform.operators", session.org.kind)) {
    await logRefused(session, "Only the platform owner takes a pilot report.");
    return plain("Only the platform owner takes a pilot report.", 403);
  }
  const op = await getOperator((await params).id);
  if (!op) return plain("No such operator.", 404);
  const now = getClock().now();
  const report = reportOf(op, await loadPilot(op), now, session.member.displayName);
  for (const orgId of new Set([session.org.id, op.id])) {
    await logAccess({
      orgId, actor: session.member, action: "pilot.report_downloaded", subject: { type: "operator", id: op.name },
      reason: `Took the pilot report for ${op.name}: counts and the operator's own answers. No player is named in it.`,
    });
  }
  const stem = op.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "operator";
  return new Response(report, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="PILOT_REPORT-${stem}.md"`,
      "cache-control": "no-store",
    },
  });
}

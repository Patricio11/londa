// A signed pack that was later re-issued, sent exactly as it was signed. Opening it is written to
// the audit log, as opening the current pack is.

import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { can } from "@/lib/guard/roles";
import { parseMonth } from "@/lib/pack/month";
import { standalone } from "@/lib/pack/render";
import { packIssueHtml } from "@/lib/platform/requests";
import { getSession } from "@/lib/session";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function GET(request: Request, { params }: { params: Promise<{ month: string; id: string }> }): Promise<Response> {
  const session = await getSession();
  if (!session) return plain("Not signed in.", 401);
  if (!can(session.member.roles, "evidence_and_audit.read")) {
    await logRefused(session, "Your role does not read evidence packs.");
    return plain("Your role does not read evidence packs.", 403);
  }
  const { month: monthId, id } = await params;
  const month = parseMonth(monthId);
  const html = month ? await packIssueHtml(session.org.id, month.id, id) : null;
  if (!month || !html) return plain("There is no such signed issue.", 404);
  const print = new URL(request.url).searchParams.get("print") === "1";
  await logAccess({ orgId: session.org.id, actor: session.member, action: "pack.opened", subject: { type: "pack", id: month.id }, reason: "Earlier signed issue", meta: { issueId: id } });
  return new Response(standalone(html, `${session.org.name}. Evidence pack, ${month.label}, earlier signed issue`, { print }), {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

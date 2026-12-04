// The evidence pack as a page of its own, for printing and for keeping. A signed pack is sent
// exactly as it was stored. It holds counts only: no player code is in it.

import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { can } from "@/lib/guard/roles";
import { parseMonth } from "@/lib/pack/month";
import { standalone } from "@/lib/pack/render";
import { getPack, packHtml } from "@/lib/pack/store";
import { getSession } from "@/lib/session";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function GET(request: Request, { params }: { params: Promise<{ month: string }> }): Promise<Response> {
  const session = await getSession();
  if (!session) return plain("Not signed in.", 401);
  if (!can(session.member.roles, "evidence_and_audit.read")) {
    await logRefused(session, "Your role does not read evidence packs.");
    return plain("Your role does not read evidence packs.", 403);
  }
  const month = parseMonth((await params).month);
  if (!month) return plain("There is no pack at this address.", 404);
  const pack = await getPack(session.org.id, month.id);
  if (!pack) return plain("This pack has not been generated.", 404);
  const html = await packHtml(session.org.id, month, pack, getClock().now());
  const print = new URL(request.url).searchParams.get("print") === "1";
  await logAccess({ orgId: session.org.id, actor: session.member, action: "pack.opened", subject: { type: "pack", id: month.id }, reason: pack.hash ? "Signed" : "Draft" });
  return new Response(standalone(html, `${session.org.name}. Evidence pack, ${month.label}`, { print }), {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { exportPath, openExport } from "@/lib/exit/exit";
import { exitOf } from "@/lib/exit/store";
import { canHere } from "@/lib/guard/roles";
import { getOperator } from "@/lib/platform/operators";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** The export of an operator that left, for the platform owner to hand over. Each download is on the record. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await getSession();
  if (!session) return plain("Sign in first.", 401);
  if (session.demo || !canHere(session.member.roles, "platform.operators", session.org.kind)) {
    await logRefused(session, "Only the platform owner downloads an operator's export.");
    return plain("Only the platform owner downloads an operator's export.", 403);
  }
  const op = await getOperator((await params).id);
  const exit = op ? await exitOf(op.id) : null;
  if (!op || !exit || exit.status !== "done" || exit.exportRemovedAt) return plain("There is no export to download.", 404);
  const size = await stat(exportPath(exit.id)).then((s) => s.size, () => null);
  if (size === null) return plain("The export file is not on this server's disk.", 404);
  for (const orgId of new Set([session.org.id, op.id])) {
    await logAccess({ orgId, actor: session.member, action: "org.exported", subject: { type: "operator", id: op.name }, reason: "Downloaded the export file.", meta: { exit: exit.id, sha256: exit.exportHash } });
  }
  const stem = op.name.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "operator";
  return new Response(Readable.toWeb(openExport(exit.id)) as unknown as ReadableStream, {
    headers: { "content-type": "application/zip", "content-length": String(size), "content-disposition": `attachment; filename="${stem}-londa-export.zip"`, "cache-control": "no-store" },
  });
}

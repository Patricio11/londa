// A door: this route sends player codes out of Londa for contact. It is listed in
// lib/guard/doors.ts and tried by the every-door test.

import { sql } from "@/db/client";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { can } from "@/lib/guard/roles";
import { exportList, getSaved } from "@/lib/lists/saved";
import { getSession } from "@/lib/session";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await getSession();
  if (!session) return plain("Not signed in.", 401);
  if (!can(session.member.roles, "lists.build_and_export")) {
    await logRefused(session, "Your role does not export promo lists.");
    return plain("Your role does not export promo lists.", 403);
  }
  const list = await getSaved(session.org.id, (await params).id);
  if (!list) return plain("There is no list at this address.", 404);

  const now = getClock().now();
  const result = await exportList(session.org.id, list, now);
  if (!result.ok) return plain(result.message, 409);

  await sql`update promo_lists set export_count = export_count + 1, last_exported_at = ${now.toISOString()}::timestamptz where id = ${list.id}`;
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "list.exported", subject: { type: "promo_list", id: list.id },
    meta: { name: list.name, players: result.codes.length, droppedSinceBuilt: result.droppedSinceBuilt, fileName: result.fileName },
  });
  return new Response(result.csv, {
    status: 200,
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${result.fileName}"`, "cache-control": "no-store" },
  });
}

// A door: this route sends player codes out of Londa for contact. It is listed in
// lib/guard/doors.ts and tried by the every-door test. CSV is the file a CRM takes: one column,
// player_code. Excel and PDF carry the same codes for people, under the list's name and what it
// was built from. Whatever the format, the same locks are applied at the moment of export, and
// the export is counted and written to the audit log.

import { sql } from "@/db/client";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { formatOf, type ExportDoc } from "@/lib/export/model";
import { fileResponse, PDF_UNAVAILABLE, writeExport } from "@/lib/export/respond";
import { formatCount, formatDateTime, formatDayWithYear } from "@/lib/format";
import { can } from "@/lib/guard/roles";
import { exportList, getSaved } from "@/lib/lists/saved";
import { refusedInSupport } from "@/lib/support/refuse";
import { getSession } from "@/lib/session";
import { localDayOf } from "@/lib/week";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
/** Codes across the PDF page, so a long list is a few pages and not dozens. */
const ACROSS = 6;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await getSession();
  if (!session) return plain("Not signed in.", 401);
  if (!can(session.member.roles, "lists.build_and_export")) {
    await logRefused(session, "Your role does not export promo lists.");
    return plain("Your role does not export promo lists.", 403);
  }
  const support = await refusedInSupport(session, "take a promo list out of Londa");
  if (support) return plain(support, 403);
  const format = formatOf(request.url);
  if (!format) return plain("Londa writes a promo list as CSV, Excel or PDF.", 400);
  const list = await getSaved(session.org.id, (await params).id);
  if (!list) return plain("There is no list at this address.", 404);

  const now = getClock().now();
  const result = await exportList(session.org.id, list, now);
  if (!result.ok) {
    if (result.reason === "product") await logRefused(session, result.message, { type: "promo_list", id: list.id }, { refused: "promo_product", product: list.filters.refusedProduct?.id ?? list.filters.product });
    return plain(result.message, 409);
  }

  const stem = result.fileName.replace(/\.csv$/, "");
  let body: Uint8Array | string | null = result.csv;
  if (format !== "csv") {
    const lines = [
      list.sentence,
      `${formatCount(result.codes.length)} ${result.codes.length === 1 ? "player" : "players"}, built from the data up to ${formatDayWithYear(localDayOf(list.dataTo))}.`,
      ...(result.droppedSinceBuilt > 0 ? [`${formatCount(result.droppedSinceBuilt)} locked since the list was saved ${result.droppedSinceBuilt === 1 ? "is" : "are"} left out.`] : []),
      `Exported by ${session.member.displayName}, ${formatDateTime(now)}. Every locked player and every player without marketing consent is left out.`,
    ];
    const doc: ExportDoc = {
      fileStem: stem,
      title: `Promo list: ${list.name}`,
      org: session.org.name,
      sample: session.org.isSample,
      lines,
      tables:
        format === "pdf"
          ? [
              {
                title: "Player codes",
                columns: Array.from({ length: ACROSS }, (_, i) => ({ key: `code_${i + 1}`, header: i === 0 ? "Player codes" : "", width: 14, mono: true })),
                rows: Array.from({ length: Math.ceil(result.codes.length / ACROSS) }, (_, r) => Array.from({ length: ACROSS }, (_, c) => result.codes[r * ACROSS + c] ?? null)),
              },
            ]
          : [{ title: "Player codes", columns: [{ key: "player_code", header: "Player code", width: 16 }], rows: result.codes.map((c) => [c]) }],
    };
    body = await writeExport(doc, format);
    if (body === null) return plain(PDF_UNAVAILABLE, 503);
  }

  await sql`update promo_lists set export_count = export_count + 1, last_exported_at = ${now.toISOString()}::timestamptz where id = ${list.id}`;
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "list.exported", subject: { type: "promo_list", id: list.id },
    meta: { name: list.name, players: result.codes.length, droppedSinceBuilt: result.droppedSinceBuilt, fileName: `${stem}.${format}`, format },
  });
  return fileResponse(body, stem, format);
}

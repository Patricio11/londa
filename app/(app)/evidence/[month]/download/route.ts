// The evidence pack as a file. PDF: the document exactly as stored, printed on A4, so a signed
// pack's PDF is the document the signature covers. Excel and CSV: the pack's tables, read from
// that same document. An earlier signed issue is downloaded the same way. Each download is
// written to the audit log with its format.

import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { formatOf, toCsv, type ExportDoc } from "@/lib/export/model";
import { packTables } from "@/lib/export/packTables";
import { packPdfHtml, PdfUnavailable, printPdf } from "@/lib/export/pdf";
import { fileResponse, PDF_UNAVAILABLE } from "@/lib/export/respond";
import { toXlsx } from "@/lib/export/xlsx";
import { formatDateTime } from "@/lib/format";
import { can } from "@/lib/guard/roles";
import { parseMonth } from "@/lib/pack/month";
import { getPack, packHtml } from "@/lib/pack/store";
import { packIssueHtml } from "@/lib/platform/requests";
import { getSession } from "@/lib/session";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function GET(request: Request, { params }: { params: Promise<{ month: string }> }): Promise<Response> {
  const session = await getSession();
  if (!session) return plain("Not signed in.", 401);
  if (!can(session.member.roles, "evidence_and_audit.read")) {
    await logRefused(session, "Your role does not read evidence packs.");
    return plain("Your role does not read evidence packs.", 403);
  }
  const format = formatOf(request.url);
  if (!format) return plain("Londa writes an evidence pack as PDF, Excel or CSV.", 400);
  const month = parseMonth((await params).month);
  if (!month) return plain("There is no pack at this address.", 404);
  const issueId = new URL(request.url).searchParams.get("issue");
  const now = getClock().now();

  let html: string | null;
  let state: string;
  if (issueId) {
    html = await packIssueHtml(session.org.id, month.id, issueId);
    state = "Earlier signed issue";
  } else {
    const pack = await getPack(session.org.id, month.id);
    html = pack ? await packHtml(session.org.id, month, pack, now) : null;
    state = pack?.hash ? `Signed by ${pack.signedBy}, ${formatDateTime(pack.signedAt!)}` : "Draft, not signed";
  }
  if (!html) return plain(issueId ? "There is no such signed issue." : "This pack has not been generated.", 404);

  const title = `Evidence pack, ${month.label}`;
  const stem = `londa-evidence-pack-${month.id}${issueId ? "-earlier-issue" : ""}`;
  let body: Uint8Array | string;
  if (format === "pdf") {
    try {
      body = await printPdf(await packPdfHtml(html, `${session.org.name}. ${title}`), { ownPages: true });
    } catch (e) {
      if (e instanceof PdfUnavailable) return plain(PDF_UNAVAILABLE, 503);
      throw e;
    }
  } else {
    const doc: ExportDoc = {
      fileStem: stem,
      title,
      org: session.org.name,
      sample: session.org.isSample,
      lines: [`${state}. The tables of the pack, as in its document.`],
      tables: packTables(html),
    };
    body = format === "xlsx" ? toXlsx(doc) : toCsv(doc);
  }
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "pack.downloaded", subject: { type: "pack", id: month.id }, reason: state,
    meta: { format, ...(issueId ? { issueId } : {}) },
  });
  return fileResponse(body, stem, format);
}

// The one way a download leaves Londa: the document, written in the asked-for format.

import { toCsv, type ExportDoc, type ExportFormat } from "@/lib/export/model";
import { PdfUnavailable, printPdf, tablesPdfHtml } from "@/lib/export/pdf";
import { toXlsx } from "@/lib/export/xlsx";

export const CONTENT_TYPE: Record<ExportFormat, string> = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

/** The file name with its ending, safe for a header. */
export function fileName(stem: string, format: ExportFormat): string {
  return `${stem.replace(/[^a-zA-Z0-9._-]+/g, "-")}.${format}`;
}

export function fileResponse(body: Uint8Array | string, stem: string, format: ExportFormat): Response {
  return new Response(typeof body === "string" ? body : (body as BodyInit), {
    status: 200,
    headers: {
      "content-type": CONTENT_TYPE[format],
      "content-disposition": `attachment; filename="${fileName(stem, format)}"`,
      "cache-control": "no-store",
    },
  });
}

export const PDF_UNAVAILABLE =
  "A PDF could not be made: this server has no browser to print it with. Open the page and use your browser's print to save it as a PDF, or download it as Excel or CSV.";

/** Writes the document. A PDF that cannot be printed gives null, so the caller logs nothing and says why. */
export async function writeExport(doc: ExportDoc, format: ExportFormat): Promise<Uint8Array | string | null> {
  if (format === "csv") return toCsv(doc);
  if (format === "xlsx") return toXlsx(doc);
  try {
    return await printPdf(await tablesPdfHtml(doc), { landscape: doc.landscape, footer: `${doc.org}. ${doc.title}` });
  } catch (e) {
    if (e instanceof PdfUnavailable) return null;
    throw e;
  }
}

import type { ReadableStream as WebStream } from "node:stream/web";
import { getImport } from "@/db/queries/imports";
import { ImportError, receiveUpload } from "@/lib/import/flow";
import { importerOrNull } from "@/lib/import/guard";
import { requestStoredCheck } from "@/lib/jobs/request";
import { UploadTooLarge } from "@/lib/import/store";

export const runtime = "nodejs";

const say = (status: number, error: string) => Response.json({ error }, { status });

/** Step 1 of an import. The file is the request body, streamed to disk as it arrives. */
export async function POST(request: Request): Promise<Response> {
  const who = await importerOrNull();
  if (!who) return say(403, "Importing files is not part of your role.");
  if (!request.body) return say(400, "No file was sent.");

  let fileName: string;
  try {
    fileName = decodeURIComponent(request.headers.get("x-file-name") ?? "");
  } catch {
    return say(400, "The file name could not be read.");
  }

  try {
    // A file that needs no questions goes straight to its check, which runs in the background.
    const id = await receiveUpload(who, fileName, null, request.body as unknown as WebStream<Uint8Array>, { check: (id) => requestStoredCheck(who, id) });
    const record = await getImport(who.orgId, id);
    return Response.json({ id, status: record?.status ?? "uploaded" });
  } catch (error) {
    if (error instanceof ImportError) return say(400, error.message);
    if (error instanceof UploadTooLarge) return say(413, "The file is larger than 500 MB. Export a shorter period and upload it again.");
    throw error;
  }
}

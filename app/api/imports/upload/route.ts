import type { ReadableStream as WebStream } from "node:stream/web";
import { getImport } from "@/db/queries/imports";
import { ImportError, receiveUpload } from "@/lib/import/flow";
import { importerOrNull } from "@/lib/import/guard";
import { requestStoredCheck } from "@/lib/jobs/request";
import { countUpload, UPLOAD_LIMIT } from "@/lib/import/limits";
import { MAX_UPLOAD_BYTES, UploadTooLarge } from "@/lib/import/store";
import { logAccess } from "@/lib/audit/logAccess";
import { isHostedDemo } from "@/lib/env";
import { HOSTED_DEMO_NO_FILES } from "@/lib/import/kinds";

export const runtime = "nodejs";

const TOO_LARGE = "The file is larger than 500 MB. Export a shorter period and upload it again.";
const say = (status: number, error: string) => Response.json({ error }, { status });

/** Step 1 of an import. The file is the request body, streamed to disk as it arrives. */
export async function POST(request: Request): Promise<Response> {
  const who = await importerOrNull();
  if (!who) return say(403, "Importing files is not part of your role.");
  if (isHostedDemo()) {
    await logAccess({ orgId: who.orgId, actor: who.member, action: "import.refused", subject: { type: "upload", id: "hosted demo" }, reason: HOSTED_DEMO_NO_FILES });
    return say(400, HOSTED_DEMO_NO_FILES);
  }
  if (!request.body) return say(400, "No file was sent.");
  // Said before a byte is read, when the browser says how large the file is.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES) return say(413, TOO_LARGE);

  const hold = await countUpload(who.orgId, who.member.id);
  if (hold) {
    const why = `More than ${UPLOAD_LIMIT.files} files were sent in ${UPLOAD_LIMIT.minutes} minutes, so no more are taken for now.`;
    if (hold.first) await logAccess({ orgId: who.orgId, actor: who.member, action: "import.refused", subject: { type: "upload", id: "too many files" }, reason: why });
    const minutes = Math.ceil(hold.retryAfter / 60);
    return Response.json({ error: `${why} Try again in ${minutes === 1 ? "a minute" : `${minutes} minutes`}.` }, { status: 429, headers: { "Retry-After": String(hold.retryAfter) } });
  }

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
    if (error instanceof UploadTooLarge) return say(413, TOO_LARGE);
    throw error;
  }
}

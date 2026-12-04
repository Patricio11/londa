// Where an uploaded file waits between upload and commit. It is streamed to disk and hashed on
// the way, so it is never held whole in memory.

import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebStream } from "node:stream/web";

export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

export class UploadTooLarge extends Error {}

function stagingDir(): string {
  // Read at run time, so the build does not trace the whole project for it.
  return resolve(/* turbopackIgnore: true */ process.cwd(), process.env.LONDA_STAGING_DIR ?? ".londa/staging");
}

export async function saveUpload(importId: string, body: WebStream<Uint8Array>): Promise<{ path: string; hash: string; bytes: number }> {
  await mkdir(stagingDir(), { recursive: true });
  // The name on disk is the import's id, never anything from the browser.
  const path = join(stagingDir(), `${importId}.csv`);
  const hash = createHash("sha256");
  let bytes = 0;
  const meter = new Transform({
    transform(chunk: Buffer, _enc, done) {
      bytes += chunk.length;
      if (bytes > MAX_UPLOAD_BYTES) return done(new UploadTooLarge());
      hash.update(chunk);
      done(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body), meter, createWriteStream(path));
  } catch (error) {
    await rm(path, { force: true });
    throw error;
  }
  return { path, hash: hash.digest("hex"), bytes };
}

export async function removeStaged(path: string | null | undefined): Promise<void> {
  if (path) await rm(path, { force: true });
}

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

/** The file is not text a person could open in a spreadsheet and save as CSV. The message says what it is. */
export class UploadNotText extends Error {}

const SIGNATURES: Array<{ bytes: number[]; what: string }> = [
  { bytes: [0x50, 0x4b, 0x03, 0x04], what: "an Excel workbook or a zip file" },
  { bytes: [0xd0, 0xcf, 0x11, 0xe0], what: "an older Excel workbook" },
  { bytes: [0x25, 0x50, 0x44, 0x46], what: "a PDF" },
  { bytes: [0x1f, 0x8b], what: "a compressed file" },
  { bytes: [0x4d, 0x5a], what: "a program" },
  { bytes: [0x89, 0x50, 0x4e, 0x47], what: "a picture" },
  { bytes: [0xff, 0xd8, 0xff], what: "a picture" },
];

/**
 * A file is a CSV by what is in it, not by its name. Looks at the first bytes for the marks of
 * other kinds of file, and at every byte for the zero byte that text never holds.
 */
export function refusalFor(chunk: Buffer, first: boolean): string | null {
  if (first) {
    for (const s of SIGNATURES) {
      if (s.bytes.every((b, i) => chunk[i] === b)) return `This file is ${s.what} named as a CSV. Open it and save it as CSV, then upload that.`;
    }
    if ((chunk[0] === 0xff && chunk[1] === 0xfe) || (chunk[0] === 0xfe && chunk[1] === 0xff)) {
      return "This file is saved as UTF-16 text. Save it as CSV UTF-8 and upload that.";
    }
  }
  if (chunk.includes(0)) return "This file is not text, so it cannot be a CSV. Open it and save it as CSV, then upload that.";
  return null;
}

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
  // A file that is not text is refused at its first bad byte, but the rest of it is still taken
  // from the browser and dropped: cutting an upload off half way leaves the browser with a broken
  // connection instead of the sentence that says why.
  let refusal: string | null = null;
  const meter = new Transform({
    transform(chunk: Buffer, _enc, done) {
      bytes += chunk.length;
      if (bytes > MAX_UPLOAD_BYTES) return done(new UploadTooLarge());
      if (refusal) return done();
      refusal = refusalFor(chunk, bytes === chunk.length);
      if (refusal) return done();
      hash.update(chunk);
      done(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body), meter, createWriteStream(path));
    if (refusal) throw new UploadNotText(refusal);
  } catch (error) {
    await rm(path, { force: true });
    throw error;
  }
  return { path, hash: hash.digest("hex"), bytes };
}

export async function removeStaged(path: string | null | undefined): Promise<void> {
  if (path) await rm(path, { force: true });
}

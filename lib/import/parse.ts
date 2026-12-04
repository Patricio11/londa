// Streaming CSV reading. A file is never loaded whole into memory: rows are handed over one at
// a time as the file is read from disk.

import { parse } from "csv-parse";
import { createReadStream } from "node:fs";
import { detectDelimiter, type Delimiter } from "@/lib/import/read";
import { open } from "node:fs/promises";

const OPTIONS = { bom: true, skip_empty_lines: true, trim: true, relax_column_count: true } as const;

/** The separator the file uses, from its first line: comma, semicolon, tab or pipe. */
export async function sniffDelimiter(path: string): Promise<Delimiter> {
  const handle = await open(path, "r");
  try {
    const buffer = Buffer.alloc(64 * 1024);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const text = buffer.subarray(0, bytesRead).toString("utf8").replace(/^\uFEFF/, "");
    return detectDelimiter(text.split(/\r?\n/, 1)[0] ?? "");
  } finally {
    await handle.close();
  }
}

/** The file's own column names: its first line, read without reading the rest. */
export async function readHeaders(path: string, delimiter: Delimiter = ","): Promise<string[]> {
  const stream = createReadStream(path, { end: 64 * 1024 });
  const parser = stream.pipe(parse({ ...OPTIONS, delimiter, to_line: 1 }));
  try {
    for await (const record of parser as AsyncIterable<string[]>) return record.map((h) => h.trim());
    return [];
  } finally {
    stream.destroy();
  }
}

export interface ParsedRow {
  /** The line of the file this row came from. The header is line 1. */
  line: number;
  record: Record<string, string>;
  /** Set when the row has more or fewer cells than the header. */
  shapeProblem?: string;
}

/** Every data row of the file, in order, keyed by the file's own column names. */
export async function* readRows(path: string, delimiter: Delimiter = ","): AsyncGenerator<ParsedRow> {
  const stream = createReadStream(path);
  const parser = stream.pipe(parse({ ...OPTIONS, delimiter, info: true }));
  let headers: string[] | null = null;
  try {
    for await (const item of parser as AsyncIterable<{ record: string[]; info: { lines: number } }>) {
      if (!headers) {
        headers = item.record.map((h) => h.trim());
        continue;
      }
      const record: Record<string, string> = {};
      headers.forEach((h, i) => {
        record[h] = item.record[i] ?? "";
      });
      const row: ParsedRow = { line: item.info.lines, record };
      if (item.record.length !== headers.length) {
        row.shapeProblem = `The row has ${item.record.length} cells and the header has ${headers.length}`;
      }
      yield row;
    }
  } finally {
    stream.destroy();
  }
}

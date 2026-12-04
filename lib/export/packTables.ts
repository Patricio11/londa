// The evidence pack's tables, read back out of its HTML, for Excel and CSV. A signed pack is
// kept only as the document that was signed, so its figures are taken from that document: the
// spreadsheet then holds exactly what the signature covers. Londa writes this HTML itself
// (lib/pack/render.ts), so its shape is known.

import type { Table } from "@/lib/export/model";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };
const text = (html: string) =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) =>
      e.startsWith("#x") ? String.fromCodePoint(parseInt(e.slice(2), 16)) : e.startsWith("#") ? String.fromCodePoint(Number(e.slice(1))) : (ENTITIES[e] ?? m),
    )
    .replace(/\s+/g, " ")
    .trim();

/** "1 234" with any kind of space between the thousands is a figure. */
function figure(value: string): number | null {
  const plain = value.replace(/[\s   ]/g, "");
  return /^-?\d+(\.\d+)?$/.test(plain) ? Number(plain) : null;
}

function readTable(html: string): { head: string[]; rows: string[][] } {
  const rowsHtml = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1]!);
  const cells = (row: string) => {
    const out: string[] = [];
    for (const m of row.matchAll(/<t[hd]([^>]*)>([\s\S]*?)<\/t[hd]>/g)) {
      out.push(text(m[2]!));
      const span = /colspan="(\d+)"/.exec(m[1]!);
      for (let i = 1; i < Number(span?.[1] ?? 1); i++) out.push("");
    }
    return out;
  };
  const [first, ...rest] = rowsHtml;
  return { head: first ? cells(first) : [], rows: rest.map(cells) };
}

export function packTables(html: string): Table[] {
  const tables: Table[] = [];
  const heads = [...html.matchAll(/<h2>([\s\S]*?)<\/h2>/g)];
  heads.forEach((h, i) => {
    const title = text(h[1]!);
    const section = html.slice(h.index! + h[0].length, heads[i + 1]?.index ?? html.length);
    // The summary is a row of figures, not a table.
    const figs = /<div class="lp-figs">([\s\S]*?)<\/div><p/.exec(section);
    if (figs) {
      const rows = [...figs[1]!.matchAll(/<b>([\s\S]*?)<\/b><span>([\s\S]*?)<\/span>/g)].map((m) => [text(m[2]!), text(m[1]!)]);
      tables.push({
        title,
        columns: [{ key: "figure", header: "Figure", width: 48 }, { key: "count", header: "Count", width: 10, num: true }],
        rows: rows.map(([label, value]) => [label!, figure(value!) ?? value!]),
      });
    }
    for (const m of section.matchAll(/<table>([\s\S]*?)<\/table>/g)) {
      const t = readTable(m[1]!);
      const numeric = t.head.map((_, c) => t.rows.length > 0 && t.rows.every((r) => (r[c] ?? "") === "" || figure(r[c]!) !== null) && t.rows.some((r) => figure(r[c] ?? "") !== null));
      tables.push({
        title,
        columns: t.head.map((h, c) => ({ key: h.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || `column_${c + 1}`, header: h || `Column ${c + 1}`, num: numeric[c], width: numeric[c] ? 12 : 28 })),
        rows: t.rows.map((r) => r.map((v, c) => (numeric[c] ? (figure(v) ?? (v === "" ? null : v)) : v))),
      });
    }
  });
  return tables;
}

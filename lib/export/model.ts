// One shape for everything Londa lets someone download: a document of titled tables. The same
// document is written as CSV, as an Excel workbook or as a PDF, so the three always agree.

export type Cell = string | number | null;

export interface Column {
  /** The CSV header: short, lower case, stable for other systems to read. */
  key: string;
  /** The header people read, in Excel and in the PDF. */
  header: string;
  /** About how many characters wide, for Excel and for the PDF's column shares. */
  width?: number;
  /** Figures: right-aligned, and written to Excel as numbers. */
  num?: boolean;
  /** Codes and seals: in the typewriter face in the PDF. */
  mono?: boolean;
  /** Left out of the PDF, where a long value would only crowd the page. False keeps it out. */
  pdf?: boolean;
}

export interface Table {
  title: string;
  note?: string;
  columns: Column[];
  rows: Cell[][];
}

export interface ExportDoc {
  /** "londa-audit-log-2026-12-03": the file name without its ending. */
  fileStem: string;
  title: string;
  org: string;
  sample: boolean;
  /** Lines under the title: what it covers, who made it and when. */
  lines: string[];
  tables: Table[];
  /** Wide tables print across the page. */
  landscape?: boolean;
}

export type ExportFormat = "csv" | "xlsx" | "pdf";
export const EXPORT_FORMATS: readonly ExportFormat[] = ["pdf", "xlsx", "csv"];

/** The asked-for format, CSV when none is named, null when it is not one Londa writes. */
export function formatOf(url: string): ExportFormat | null {
  const asked = new URL(url).searchParams.get("format");
  if (asked === null || asked === "") return "csv";
  return (EXPORT_FORMATS as readonly string[]).includes(asked) ? (asked as ExportFormat) : null;
}

export const SAMPLE_LINE = "Sample data. These players are not real.";

/** A cell that starts with =, +, - or @ would be run as a formula by a spreadsheet. It gets a leading apostrophe. */
export function csvCell(value: Cell): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * CSV for other systems. One table: its header and rows, nothing else, so a CRM can take it as
 * it is. Several tables: each under its title, with a blank line between.
 */
export function toCsv(doc: ExportDoc): string {
  const one = (t: Table) => [t.columns.map((c) => csvCell(c.key)).join(","), ...t.rows.map((r) => r.map(csvCell).join(","))];
  if (doc.tables.length === 1) return `${one(doc.tables[0]!).join("\n")}\n`;
  const out: string[] = [];
  for (const t of doc.tables) {
    if (out.length > 0) out.push("");
    out.push(csvCell(t.title), ...one(t));
  }
  return `${out.join("\n")}\n`;
}

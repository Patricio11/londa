// PDFs, printed by a headless Chromium from HTML: the evidence pack exactly as it was stored and
// signed, and any other download as a plain A4 document of its tables. Chromium is the browser
// the end-to-end tests already use; a server that sends PDFs needs it installed
// (`npx playwright install chromium`). Without it the download says so and the browser's own
// print stays open.

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Browser } from "playwright-core";
import { SAMPLE_LINE, type ExportDoc, type Table } from "@/lib/export/model";

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

let browser: Promise<Browser> | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;

/** One browser for the whole server, started on the first PDF and closed after a quiet minute. */
async function getBrowser(): Promise<Browser> {
  if (!browser) {
    browser = import("playwright-core").then(({ chromium }) => chromium.launch({ headless: true }));
    browser.catch(() => {
      browser = null;
    });
  }
  return browser;
}

function closeLater() {
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => {
    const open = browser;
    browser = null;
    void open?.then((b) => b.close()).catch(() => undefined);
  }, 60_000);
  idle.unref?.();
}

const fontCache = new Map<string, string>();
/** A font from node_modules as a data address, so the PDF uses Londa's own faces wherever it is printed. */
async function fontFace(family: string, file: string, weight: string): Promise<string> {
  try {
    let data = fontCache.get(file);
    if (!data) {
      data = (await readFile(path.join(process.cwd(), "node_modules", file))).toString("base64");
      fontCache.set(file, data);
    }
    return `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${data}) format("woff2");font-weight:${weight};font-style:normal}`;
  } catch {
    return "";
  }
}

export class PdfUnavailable extends Error {}

/** Prints HTML to PDF bytes. Throws PdfUnavailable when no browser can be started. */
export async function printPdf(
  html: string,
  o: { landscape?: boolean; footer?: string; ownPages?: boolean } = {},
): Promise<Uint8Array> {
  let b: Browser;
  try {
    b = await getBrowser();
  } catch (e) {
    throw new PdfUnavailable(e instanceof Error ? e.message : String(e));
  }
  const context = await b.newContext();
  try {
    const page = await context.newPage();
    // Nothing is fetched while printing: the document carries everything it shows.
    await page.route("**/*", (route) => (route.request().url().startsWith("data:") ? route.continue() : route.abort()));
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const footer = o.footer
      ? `<div style="font-family:sans-serif;font-size:7.5pt;color:#444;width:100%;padding:0 14mm;display:flex;justify-content:space-between;gap:12pt"><span>${esc(o.footer)}</span><span style="white-space:nowrap">Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`
      : "<span></span>";
    const pdf = await page.pdf(
      o.ownPages
        ? { preferCSSPageSize: true, printBackground: true }
        : {
            format: "A4",
            landscape: o.landscape ?? false,
            printBackground: true,
            displayHeaderFooter: true,
            headerTemplate: "<span></span>",
            footerTemplate: footer,
            margin: { top: "14mm", bottom: "16mm", left: "14mm", right: "14mm" },
          },
    );
    return new Uint8Array(pdf);
  } finally {
    await context.close().catch(() => undefined);
    closeLater();
  }
}

/** The evidence pack's stored fragment, untouched, with the serif it was drawn in. */
export async function packPdfHtml(fragment: string, title: string): Promise<string> {
  const serif = await fontFace("Source Serif 4 Variable", "@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2", "200 900");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${serif}body{margin:0;background:#fff}</style></head><body>${fragment}</body></html>`;
}

function tableHtml(t: Table, showTitle: boolean): string {
  const cols = t.columns.map((c, i) => ({ c, i })).filter(({ c }) => c.pdf !== false);
  const total = cols.reduce((s, { c }) => s + Math.max(6, Math.min(48, c.width ?? 14)), 0);
  const colgroup = cols.map(({ c }) => `<col style="width:${((Math.max(6, Math.min(48, c.width ?? 14)) / total) * 100).toFixed(2)}%">`).join("");
  const head = cols.map(({ c }) => `<th class="${c.num ? "r" : ""}">${esc(c.header)}</th>`).join("");
  const body =
    t.rows.length === 0
      ? `<tr><td colspan="${cols.length}" class="none">Nothing to show.</td></tr>`
      : t.rows
          .map(
            (r) =>
              `<tr>${cols
                .map(({ c, i }) => {
                  const v = r[i];
                  const text = v === null || v === undefined ? "" : typeof v === "number" ? v.toLocaleString("en-ZA").replace(/,/g, " ") : v;
                  return `<td class="${[c.num ? "r" : "", c.mono ? "m" : ""].join(" ").trim()}">${esc(text)}</td>`;
                })
                .join("")}</tr>`,
          )
          .join("");
  return (
    `<section>${showTitle ? `<h2>${esc(t.title)}</h2>` : ""}${t.note ? `<p class="note">${esc(t.note)}</p>` : ""}` +
    `<table><colgroup>${colgroup}</colgroup><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></section>`
  );
}

/** A plain A4 document of the tables, in Londa's sans, that never runs off the page: columns share the width and long values wrap. */
export async function tablesPdfHtml(doc: ExportDoc): Promise<string> {
  const faces = (
    await Promise.all([
      fontFace("IBM Plex Sans", "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2", "400"),
      fontFace("IBM Plex Sans", "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2", "600"),
      fontFace("IBM Plex Mono", "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2", "400"),
    ])
  ).join("");
  const css =
    `${faces}` +
    `*{box-sizing:border-box;margin:0;padding:0}` +
    `body{font-family:"IBM Plex Sans",Arial,sans-serif;font-size:8.5pt;line-height:1.35;color:#111}` +
    `.sample{display:inline-block;border:1.2pt solid #000;padding:1.5pt 5pt;font-size:7.5pt;font-weight:600;letter-spacing:.06em;text-transform:uppercase;margin-bottom:8pt}` +
    `.org{font-weight:600;font-size:9pt}` +
    `h1{font-size:16pt;font-weight:600;margin:2pt 0 4pt}` +
    `.lines p{color:#444;margin-bottom:1.5pt}` +
    `header{border-bottom:1.2pt solid #000;padding-bottom:7pt;margin-bottom:10pt}` +
    `h2{font-size:11pt;font-weight:600;margin:12pt 0 4pt;break-after:avoid}` +
    `.note{color:#444;margin-bottom:4pt}` +
    `table{width:100%;border-collapse:collapse;table-layout:fixed}` +
    `thead{display:table-header-group}` +
    `th{text-align:left;font-weight:600;border-bottom:1pt solid #000;padding:3pt 4pt;vertical-align:bottom}` +
    `td{border-bottom:.5pt solid #bbb;padding:2.5pt 4pt;vertical-align:top;overflow-wrap:anywhere;word-break:break-word}` +
    `tr{break-inside:avoid}` +
    `.r{text-align:right;font-variant-numeric:tabular-nums}` +
    `.m{font-family:"IBM Plex Mono",monospace;font-size:7.5pt}` +
    `.none{color:#666}`;
  const showTitles = doc.tables.length > 1;
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(doc.title)}</title><style>${css}</style></head><body>` +
    `<header>${doc.sample ? `<p class="sample">${esc(SAMPLE_LINE)}</p>` : ""}<p class="org">${esc(doc.org)}</p><h1>${esc(doc.title)}</h1>` +
    `<div class="lines">${doc.lines.map((l) => `<p>${esc(l)}</p>`).join("")}</div></header>` +
    doc.tables.map((t) => tableHtml(t, showTitles)).join("") +
    `</body></html>`
  );
}

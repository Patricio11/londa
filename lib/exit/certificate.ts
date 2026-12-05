// The certificate an operator is given when it leaves: what was exported, what was deleted, table
// by table, and what was kept and why. Pure: the same exit always gives the same characters, so
// the certificate is stored with its SHA-256 and can be compared later.

import { formatCount, formatDateTime } from "@/lib/format";
import type { ExportFile, Kept } from "@/lib/exit/store";

export interface CertificateFacts {
  operator: { name: string; licenceNumber: string | null; licensingBoard: string | null; isSample: boolean };
  reason: string;
  askedBy: string;
  askedAt: Date;
  finishedAt: Date;
  exported: { file: string; bytes: number; sha256: string; files: ExportFile[] };
  /** Rows deleted by table, in words a reader knows. */
  removed: Array<{ what: string; rows: number }>;
  signIns: number;
  stagedFiles: number;
  kept: Kept[];
  audit: { entries: number; seal: string | null };
}

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const CERTIFICATE_CSS = `
.lc{color:#000;background:#fff;font-family:"Source Serif 4 Variable","Source Serif 4",Georgia,serif;font-size:10.5pt;line-height:1.45;max-width:210mm;margin:0 auto;padding:14mm 17mm;border:1px solid #c6bfaf;display:flex;flex-direction:column;gap:12pt}
.lc *{box-sizing:border-box;margin:0;padding:0}
.lc-sample{border:1.5pt solid #000;padding:2pt 6pt;font-size:8.5pt;letter-spacing:.06em;text-transform:uppercase;font-weight:600;align-self:flex-start}
.lc h1{font-size:20pt;line-height:1.15;font-weight:600}
.lc h2{font-size:12.5pt;font-weight:600;border-bottom:.75pt solid #000;padding-bottom:2pt;margin-bottom:5pt}
.lc table{width:100%;border-collapse:collapse;font-size:9.5pt;font-variant-numeric:tabular-nums}
.lc th{text-align:left;font-weight:600;border-bottom:.75pt solid #000;padding:2.5pt 8pt 2.5pt 0}
.lc td{border-bottom:.5pt solid #999;padding:2.5pt 8pt 2.5pt 0;vertical-align:top}
.lc .r{text-align:right;padding-right:0;white-space:nowrap}
.lc .r + td,.lc .r + th{padding-left:16pt}
.lc tr.lc-total td{border-top:.75pt solid #000;border-bottom:0;font-weight:600}
.lc-mono{font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:8.5pt;word-break:break-all}
.lc-note{font-size:9pt}
@media print{.lc{border:0;padding:0}}
`;

export function renderCertificate(f: CertificateFacts): string {
  const total = f.removed.reduce((a, r) => a + r.rows, 0);
  const rows = f.removed.map((r) => `<tr><td>${esc(r.what)}</td><td class="r">${formatCount(r.rows)}</td></tr>`).join("");
  const kept = f.kept.map((k) => `<tr><td>${esc(k.what)}</td><td class="r">${formatCount(k.count)}</td><td>${esc(k.why)}</td></tr>`).join("");
  const files = f.exported.files.map((x) => `<tr><td>${esc(x.name)}</td><td class="r">${x.rows === null ? "" : formatCount(x.rows)}</td><td class="lc-mono">${esc(x.sha256)}</td></tr>`).join("");
  return `<style>${CERTIFICATE_CSS}</style><article class="lc">
${f.operator.isSample ? `<p class="lc-sample">Sample data. This operator and its players are not real.</p>` : ""}
<h1>Certificate of deletion</h1>
<p><strong>${esc(f.operator.name)}</strong>${f.operator.licenceNumber ? `, licence ${esc(f.operator.licenceNumber)}` : ""}${f.operator.licensingBoard ? `, ${esc(f.operator.licensingBoard)}` : ""}.</p>
<p>Londa exported this operator's records and then deleted its data. The work was asked for by ${esc(f.askedBy)} on ${esc(formatDateTime(f.askedAt))} and finished on ${esc(formatDateTime(f.finishedAt))}.</p>
<p><strong>Reason given:</strong> ${esc(f.reason)}</p>
<section><h2>Deleted</h2>
<table><thead><tr><th>What</th><th class="r">Rows deleted</th></tr></thead><tbody>${rows}
<tr class="lc-total"><td>All rows</td><td class="r">${formatCount(total)}</td></tr></tbody></table>
<p class="lc-note">Also removed: ${formatCount(f.signIns)} ${f.signIns === 1 ? "person's sign-in" : "people's sign-ins"} (the account, its password, its authenticator app and its sessions, for staff who worked at no other operator), and ${formatCount(f.stagedFiles)} uploaded ${f.stagedFiles === 1 ? "file" : "files"} still waiting on disk.</p></section>
<section><h2>Kept, and why</h2>
<table><thead><tr><th>What</th><th class="r">Rows</th><th>Why</th></tr></thead><tbody>${kept}</tbody></table>
<p class="lc-note">The audit log held ${formatCount(f.audit.entries)} entries when this certificate was made${f.audit.seal ? `, the newest sealed <span class="lc-mono">${esc(f.audit.seal)}</span>` : ""}.</p></section>
<section><h2>Exported before deletion</h2>
<p>${esc(f.exported.file)}, ${formatCount(f.exported.bytes)} bytes. SHA-256 <span class="lc-mono">${esc(f.exported.sha256)}</span></p>
<table><thead><tr><th>File</th><th class="r">Rows</th><th>SHA-256</th></tr></thead><tbody>${files}</tbody></table></section>
<p class="lc-note">Backups made before this date still hold the deleted data until they pass out of the backup period. They are sealed, are opened only to restore the whole service, and a restore is followed by this deletion again.</p>
</article>`;
}

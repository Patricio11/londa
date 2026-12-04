// The evidence pack as a document (DESIGN.md 6: the document sheet). Pure: the same figures
// always give the same characters, so a signed pack can be stored, hashed and compared. Five
// A4 pages (four in a pack made before Phase 10A), serif, black on white, the level marks drawn in black. No player code appears.

import { GROUP_LABEL, GROUP_OF, PRODUCT_GROUPS, PRODUCT_LABEL, type Product } from "@/lib/engine/products";

/** "sports, horse racing and lucky numbers". */
function words(products: readonly string[]): string {
  const names = products.map((p) => (PRODUCT_LABEL[p as Product] ?? p).toLowerCase());
  if (names.length === 0) return "nothing";
  return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
import { SIGNAL_NAME } from "@/lib/engine/rules";
import type { SignalId } from "@/lib/engine/types";
import { formatCount, formatDateTime, formatDayWithYear } from "@/lib/format";
import { LOCK_REASON_LABEL, VISIBLE_LOCKS } from "@/lib/guard/promotable";
import { KIND_LABEL } from "@/lib/import/kinds";
import type { PackDocument, PackGames, Response } from "@/lib/pack/figures";
import { DEADLINE_WORDS } from "@/lib/work/clocks";
import { durationWords } from "@/lib/results/compare";
import { PROTECT_ACTION_LABEL, type ProtectAction } from "@/lib/work/kinds";
import { dayFromIso } from "@/lib/week";

export interface Signature {
  name: string;
  at: Date;
  /** The audit log as it stood at signing. Null when it held nothing. */
  audit?: { entries: number; seal: string } | null;
}

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = formatCount;
const day = (iso: string) => formatDayWithYear(dayFromIso(iso));
const plural = (count: number, one: string, many: string) => `${n(count)} ${count === 1 ? one : many}`;

/** The level marks, as on the lists: one, two or three strokes. Drawn with borders so they print. */
const marks = (count: number) => `<span class="lp-marks" aria-hidden="true">${"<i></i>".repeat(count)}</span>`;


export const PACK_CSS = `
.lp{color:#000;font-family:"Source Serif 4 Variable","Source Serif 4",Georgia,serif;font-size:10.5pt;line-height:1.42;display:flex;flex-direction:column;align-items:center;gap:24px}
.lp *{box-sizing:border-box;margin:0;padding:0}
.lp-page{background:#fff;color:#000;width:100%;max-width:210mm;aspect-ratio:210/297;padding:14mm 17mm 12mm;display:flex;flex-direction:column;gap:11pt;border:1px solid #c6bfaf}
.lp-sample{border:1.5pt solid #000;padding:2pt 6pt;font-size:8.5pt;letter-spacing:.06em;text-transform:uppercase;font-weight:600;align-self:flex-start}
.lp-head{display:flex;justify-content:space-between;gap:12pt;align-items:flex-end;border-bottom:1.5pt solid #000;padding-bottom:6pt}
.lp-head p{font-size:9pt}
.lp-op{font-size:13pt;font-weight:600}
.lp h1{font-size:21pt;line-height:1.15;font-weight:600;letter-spacing:-.01em}
.lp h2{font-size:12.5pt;font-weight:600;border-bottom:.75pt solid #000;padding-bottom:2pt}
.lp-sec{display:flex;flex-direction:column;gap:6pt}
.lp-note{font-size:9pt;color:#222}
.lp-state{font-weight:600}
.lp-wrap{overflow-x:auto}
.lp table{width:100%;border-collapse:collapse;font-size:9.5pt;font-variant-numeric:tabular-nums}
.lp th{text-align:left;font-weight:600;border-bottom:.75pt solid #000;padding:2.5pt 6pt 2.5pt 0;vertical-align:bottom}
.lp td{border-bottom:.5pt solid #999;padding:2.5pt 6pt 2.5pt 0;vertical-align:top}
.lp .r{text-align:right;padding-right:0;padding-left:6pt}
.lp .r + :not(.r){padding-left:14pt}
.lp tr.lp-total td{border-top:.75pt solid #000;border-bottom:0;font-weight:600}
.lp-marks{display:inline-flex;gap:1.5pt;margin-right:4pt;vertical-align:-1pt}
.lp-marks i{display:block;width:0;height:8.5pt;border-left:2.25pt solid #000}
.lp-figs{display:grid;grid-template-columns:repeat(4,1fr);border:.75pt solid #000}
.lp-figs div{padding:5pt 7pt;border-left:.5pt solid #999}
.lp-figs div:first-child{border-left:0}
.lp-figs b{display:block;font-size:17pt;line-height:1.1;font-weight:600;font-variant-numeric:tabular-nums}
.lp-figs span{font-size:8.5pt}
.lp-sign{display:grid;grid-template-columns:1fr 1fr;gap:18pt;margin-top:4pt}
.lp-sign div{border-top:.75pt solid #000;padding-top:3pt;min-height:30pt}
.lp-sign small{display:block;font-size:8.5pt}
.lp-foot{margin-top:auto;display:flex;justify-content:space-between;gap:12pt;border-top:.5pt solid #000;padding-top:4pt;font-size:8.5pt}
.lp-page,.lp-sec,.lp-wrap{min-width:0}
.lp-sec,.lp-wrap{max-width:100%}
@media screen and (max-width:640px){
  .lp-page{aspect-ratio:auto;padding:16px 14px;gap:14px}
  .lp-head{flex-direction:column;align-items:flex-start;gap:4pt}
  .lp-figs{grid-template-columns:1fr 1fr}
  .lp-figs div:nth-child(3){border-left:0}
  .lp-figs div:nth-child(n+3){border-top:.5pt solid #999}
  .lp-sign{grid-template-columns:1fr}
  .lp-foot{margin-top:8pt}
  .lp h1{font-size:17pt}
}
@media print{
  @page{size:A4;margin:0}
  .lp{display:block}
  .lp-page{width:210mm;height:297mm;max-width:none;aspect-ratio:auto;border:0;break-after:page;page-break-after:always;overflow:hidden}
  .lp-page:last-child{break-after:auto;page-break-after:auto}
  .lp-wrap{overflow:visible}
}
`.trim();

function responseRow(label: string, r: Response, total = false): string {
  const time = r.medianMs === null || r.longestMs === null ? `<td colspan="2">No action recorded</td>` : `<td>${esc(durationWords(r.medianMs))}</td><td>${esc(durationWords(r.longestMs))}</td>`;
  return `<tr${total ? ' class="lp-total"' : ""}><td>${label}</td><td class="r">${n(r.flagged)}</td><td class="r">${n(r.actedOn)}</td><td class="r">${n(r.onTime)}</td><td class="r">${n(r.flagged - r.actedOn)}</td>${time}</tr>`;
}

/** The pack, as one fragment of HTML with its own styles. This is what is stored and hashed when it is signed. */
export function renderPack(doc: PackDocument, signature: Signature | null): string {
  const period = `${day(doc.month.from)} to ${day(doc.month.to)}`;
  const state = signature ? `Signed by ${esc(signature.name)}, ${esc(formatDateTime(signature.at))}` : "Draft. Not signed.";
  const scored = doc.weeks.filter((w) => w.asOf !== null);
  const sample = doc.operator.isSample ? `<p class="lp-sample">Sample data. These players are not real.</p>` : "";
  // A pack made before Phase 10A has no every-game section, and keeps its four pages and its numbering.
  const games = doc.games;
  const pages = games ? 5 : 4;
  const later = games ? 1 : 0;

  const head = `${sample}<header class="lp-head"><div><p class="lp-op">${esc(doc.operator.name)}</p><p>Licence number ${esc(doc.operator.licenceNumber ?? "not on record")}${doc.operator.licensingBoard ? `, ${esc(doc.operator.licensingBoard)}` : ""}</p></div><div><p>Player protection evidence pack</p><p>${esc(doc.month.label)}</p></div></header>`;
  const foot = (page: number) => `<footer class="lp-foot"><span>${esc(doc.operator.name)}. Evidence pack, ${esc(doc.month.label)}. ${state}</span><span>Page ${page} of ${pages}</span></footer>`;
  const page = (number: number, body: string) => `<section class="lp-page" data-page="${number}">${head}${body}${foot(number)}</section>`;

  const coverage =
    doc.dataFrom === null || doc.dataTo === null
      ? "The imported files hold nothing for this month."
      : doc.coversMonth
        ? `The imported files cover every day of the month, ${day(doc.dataFrom)} to ${day(doc.dataTo)}.`
        : `The imported files cover ${day(doc.dataFrom)} to ${day(doc.dataTo)}. They do not cover the whole month, and nothing in this pack speaks for the days outside them.`;

  const lockedTotals = VISIBLE_LOCKS.map((reason) => ({ reason, most: Math.max(0, ...scored.map((w) => w.locked[reason] ?? 0)) }));
  const mostLocked = Math.max(0, ...scored.map((w) => w.lockedPlayers));
  const silenced = scored.reduce((sum, w) => sum + w.silenced, 0);

  // Page 1: what the pack is, the summary, players flagged by level.
  const one = page(
    1,
    `<div class="lp-sec"><h1>Player protection evidence pack</h1><p>${esc(doc.month.label)}: ${period}.</p><p class="lp-state">${state}</p></div>` +
      `<div class="lp-sec"><h2>Summary</h2>` +
      `<div class="lp-figs"><div><b>${n(doc.players.total)}</b><span>players flagged for protection</span></div><div><b>${n(doc.response.actedOn)}</b><span>of ${n(doc.response.flagged)} flags with an action recorded</span></div><div><b>${n(doc.exclusions.requested)}</b><span>self-exclusions requested</span></div><div><b>${n(mostLocked)}</b><span>most players locked out of promotion in a week</span></div></div>` +
      `<p>${coverage} ${plural(scored.length, "weekly list was", "weekly lists were")} built in the month. A week belongs to the month its Monday falls in.</p>` +
      `<p>Every figure here is counted from the records at the time the pack is made: the imported files, the weekly lists, and what staff recorded. The pack holds counts only. No player can be identified from it.</p></div>` +
      `<div class="lp-sec"><h2>1. Players flagged, by level</h2>` +
      `<div class="lp-wrap"><table><thead><tr><th>Week</th><th>Built from the data to</th><th class="r">${marks(3)}Act now</th><th class="r">${marks(2)}Concern</th><th class="r">${marks(1)}Watch</th><th class="r">All</th></tr></thead><tbody>` +
      doc.weeks
        .map((w) =>
          w.asOf === null
            ? `<tr><td>Week ${w.week}, from ${day(w.monday)}</td><td colspan="5">No list was built: no import reached this week.</td></tr>`
            : `<tr><td>Week ${w.week}, from ${day(w.monday)}</td><td>${day(w.asOf)}</td><td class="r">${n(w.byLevel.act_now)}</td><td class="r">${n(w.byLevel.concern)}</td><td class="r">${n(w.byLevel.watch)}</td><td class="r">${n(w.byLevel.act_now + w.byLevel.concern + w.byLevel.watch)}</td></tr>`,
        )
        .join("") +
      `<tr class="lp-total"><td colspan="2">Different players in the month, by the highest level each reached</td><td class="r">${n(doc.players.act_now)}</td><td class="r">${n(doc.players.concern)}</td><td class="r">${n(doc.players.watch)}</td><td class="r">${n(doc.players.total)}</td></tr>` +
      `</tbody></table></div>` +
      `<p class="lp-note">A player flagged in three weeks is in three rows and is counted once in the last. Watch means one risk marker, Concern two or one serious marker, Act now three or more.</p></div>`,
  );

  // Page 2: time to first action, actions by type.
  const two = page(
    2,
    `<div class="lp-sec"><h2>2. Time from flag to first action</h2>` +
      `<div class="lp-wrap"><table><thead><tr><th>Level</th><th class="r">Flags</th><th class="r">Acted on</th><th class="r">On time</th><th class="r">No action yet</th><th>Median time</th><th>Longest time</th></tr></thead><tbody>` +
      responseRow(`${marks(3)}Act now`, doc.response.byLevel.act_now) +
      responseRow(`${marks(2)}Concern`, doc.response.byLevel.concern) +
      responseRow(`${marks(1)}Watch`, doc.response.byLevel.watch) +
      responseRow("All levels", doc.response, true) +
      `</tbody></table></div>` +
      `<p class="lp-note">A flag is one player on the Protect list for one week. Time runs from the start of the Monday the list was for to the first action staff recorded about that player for that week. A flag with no action is counted, not left out. On time means the first action came within the deadline for the level: ${esc(DEADLINE_WORDS)} Weekends and South African public holidays are not working days.</p></div>` +
      `<div class="lp-sec"><h2>3. Actions recorded, by type</h2>` +
      `<div class="lp-wrap"><table><thead><tr><th>Action</th><th class="r">Times recorded</th></tr></thead><tbody>` +
      doc.actions.map((a) => `<tr><td>${esc(PROTECT_ACTION_LABEL[a.action as ProtectAction] ?? a.action)}</td><td class="r">${n(a.count)}</td></tr>`).join("") +
      `<tr class="lp-total"><td>All actions</td><td class="r">${n(doc.actionsTotal)}</td></tr></tbody></table></div>` +
      `<p class="lp-note">Each action was chosen from this fixed list and carries a written note, kept in the player's action log. Londa records what was done. It does not measure what an action achieved.</p></div>`,
  );

  // Page 3: exclusions and breaks, promotions withheld.
  const ex = doc.exclusions;
  const three = page(
    3,
    `<div class="lp-sec"><h2>4. Self-exclusions and cooling-off breaks</h2>` +
      `<div class="lp-wrap"><table><thead><tr><th>Self-exclusions requested in the month</th><th class="r">Players</th></tr></thead><tbody>` +
      `<tr><td>Applied on the day requested</td><td class="r">${n(ex.sameDay)}</td></tr>` +
      `<tr><td>Applied on a later day${ex.late > 0 ? ` (the longest wait was ${plural(ex.longestLateDays, "day", "days")})` : ""}</td><td class="r">${n(ex.late)}</td></tr>` +
      `<tr><td>No applied date in the file</td><td class="r">${n(ex.notApplied)}</td></tr>` +
      `<tr class="lp-total"><td>All requested</td><td class="r">${n(ex.requested)}</td></tr></tbody></table></div>` +
      `<p>${plural(doc.breaks, "cooling-off break", "cooling-off breaks")} on record ran into or past this month.</p>` +
      `<p class="lp-note">Self-exclusions and breaks are read from the operator's players file. Londa cannot start, change or end one. The file gives the dates and not who applied an exclusion, so this pack does not say. It carries only the day a break runs to, not the day it began.</p></div>` +
      `<div class="lp-sec"><h2>5. Promotions withheld by the lock</h2>` +
      `<div class="lp-wrap"><table><thead><tr><th>Week</th>${VISIBLE_LOCKS.map((r) => `<th class="r">${esc(LOCK_REASON_LABEL[r].replace("On Protect at ", ""))}</th>`).join("")}<th class="r">Players locked</th></tr></thead><tbody>` +
      scored.map((w) => `<tr><td>Week ${w.week}</td>${VISIBLE_LOCKS.map((r) => `<td class="r">${n(w.locked[r] ?? 0)}</td>`).join("")}<td class="r">${n(w.lockedPlayers)}</td></tr>`).join("") +
      (scored.length === 0 ? `<tr><td colspan="${VISIBLE_LOCKS.length + 2}">No list was built in this month.</td></tr>` : "") +
      `<tr class="lp-total"><td>Most in any week</td>${lockedTotals.map((t) => `<td class="r">${n(t.most)}</td>`).join("")}<td class="r">${n(mostLocked)}</td></tr></tbody></table></div>` +
      `<p>A locked player is on no promotional list and in no export, and no contact can be recorded for them. A player locked for two reasons is counted under both and once in the last column. ${plural(silenced, "time", "times")} a win-back rule fired for a player who was locked or at Concern in the 90 days before, and was held back.</p>` +
      `<p>${plural(doc.lists.built, "promotional list was", "promotional lists were")} built in the month${
        doc.lists.built === 0
          ? "."
          : `. Held back from them: ${VISIBLE_LOCKS.filter((r) => doc.lists.heldBack[r]).map((r) => `${n(doc.lists.heldBack[r]!)} ${LOCK_REASON_LABEL[r].toLowerCase()}`).join(", ") || "nobody for a lock"}${doc.lists.heldBack.no_marketing_consent ? `, and ${n(doc.lists.heldBack.no_marketing_consent)} with no marketing consent` : ""}.`
      } ${plural(doc.lists.exports, "export was", "exports were")} made${doc.lists.droppedAtExport > 0 ? `, and ${plural(doc.lists.droppedAtExport, "player locked after a list was saved was", "players locked after a list was saved were")} left out at export` : ""}.</p>` +
      sendsParagraph(doc) +
      `</div>`,
  );

  const gamesPage = games ? page(4, gamesSection(games)) : "";

  // The last page: rule sets, imports, signature.
  const four = page(
    4 + later,
    `<div class="lp-sec"><h2>${6 + later}. Rule sets in force</h2>` +
      (doc.ruleSets.length === 0
        ? `<p>No list was built in this month, so no rule set was used.</p>`
        : `<div class="lp-wrap"><table><thead><tr><th>Version</th><th>Made</th><th>Used for</th><th>Note</th></tr></thead><tbody>` +
          doc.ruleSets.map((r) => `<tr><td>${n(r.version)}</td><td>${esc(formatDateTime(new Date(r.createdAt)))}</td><td>${r.weeks.map((w) => `Week ${w}`).join(", ")}</td><td>${esc(r.note)}</td></tr>`).join("") +
          `</tbody></table></div>`) +
      (doc.skipped.length > 0
        ? `<p class="lp-note">Rules not used: ${doc.skipped.map((s) => `${esc(SIGNAL_NAME[s.signalId as SignalId] ?? s.signalId)} (${esc(s.why.replace(/\.$/, ""))})`).join("; ")}.</p>`
        : "") +
      `</div>` +
      `<div class="lp-sec"><h2>${7 + later}. Imports covering the period</h2>` +
      (doc.imports.length === 0
        ? `<p>No committed import holds data for this month.</p>`
        : `<div class="lp-wrap"><table><thead><tr><th>File</th><th>Holds</th><th>Data from</th><th>Data to</th><th class="r">Rows</th><th>Imported</th></tr></thead><tbody>` +
          doc.imports.map((i) => `<tr><td>${esc(i.fileName)}</td><td>${esc(KIND_LABEL[i.kind as keyof typeof KIND_LABEL] ?? i.kind)}</td><td>${i.dataFrom ? day(i.dataFrom) : ""}</td><td>${i.dataTo ? day(i.dataTo) : ""}</td><td class="r">${n(i.rows)}</td><td>${esc(formatDateTime(new Date(i.committedAt)))}${i.by ? `, ${esc(i.by)}` : ""}</td></tr>`).join("") +
          `</tbody></table></div>`) +
      `</div>` +
      `<div class="lp-sec"><h2>Signature</h2>` +
      `<p>${signature ? "I have reviewed this pack. It is a true account of what the records held when I signed it." : "This pack is a draft. It has not been reviewed or signed, and its figures move as records change."}</p>` +
      `<div class="lp-sign"><div><strong>${signature ? esc(signature.name) : ""}</strong><small>Protection officer</small></div><div><strong>${signature ? esc(formatDateTime(signature.at)) : ""}</strong><small>Date and time signed</small></div></div>` +
      `<p class="lp-note">A signed pack is kept exactly as it was signed. Records imported or changed afterwards do not alter it.</p>` +
      (signature?.audit
        ? `<p class="lp-note">The audit log held ${n(signature.audit.entries)} ${signature.audit.entries === 1 ? "entry" : "entries"} when this pack was signed. Seal of the newest: <span style="font-family:monospace;word-break:break-all">${esc(signature.audit.seal)}</span>. The log can be checked against this seal at any time.</p>`
        : "") +
      `</div>`,
  );

  return `<style>${PACK_CSS}</style><div class="lp">${one}${two}${three}${gamesPage}${four}</div>`;
}

/** Section 6 (Phase 10A): who on Protect plays what, sittings of four hours or longer, and promotions refused for a product. */
function gamesSection(g: PackGames): string {
  const groups = PRODUCT_GROUPS.filter((k) => k !== "other" || g.protectByGroup.other > 0);
  return (
    `<div class="lp-sec"><h2>6. Every game the players play</h2>` +
    `<div class="lp-wrap"><table><thead><tr><th>Kind of game played</th><th class="r">Players on Protect in the month</th></tr></thead><tbody>` +
    groups.map((k) => `<tr><td>${esc(k === "casino" ? "Casino games" : GROUP_LABEL[k])}</td><td class="r">${n(g.protectByGroup[k])}</td></tr>`).join("") +
    `</tbody></table></div>` +
    `<p class="lp-note">Betting is sports, horse racing and virtual sports. Numbers is lucky numbers. Casino games are slots, live casino, table games, and crash and instant games. A player who plays two kinds is counted under both. The same signals watch every product: losses, deposits, time and the pace of play.</p>` +
    (g.longSittings === null
      ? `<p data-pack="sittings">No game sessions file has been imported, so this pack cannot say how long players sat at casino games.</p>`
      : `<p data-pack="sittings">${plural(g.longSittings.sittings, "sitting of four hours or longer", "sittings of four hours or longer")} ended in the month, by ${plural(g.longSittings.players, "player", "players")}. A sitting joins game sessions with less than 15 minutes between them, on any game.</p>`) +
    `<p data-pack="casino">When this pack was made the operator promoted ${esc(words(g.promoted ?? ["sports", "horse_racing", "lucky_numbers"]))}. ${
      (g.promoted ?? []).some((p) => GROUP_OF[p as Product] === "casino")
        ? "A casino product is promoted only after the platform owner grants it."
        : "No casino product was promoted."
    } A promotional list is built only for a promoted product, and every player who plays nothing promoted is left out: ${plural(g.notPromotedHeldBack, "place on a list was", "places on lists were")} withheld for that reason in the month. ${
      g.productRefusals === 0
        ? "Nobody asked for a promotional list for a product that is not promoted."
        : `${plural(g.productRefusals, "request for a promotional list for a product that is not promoted was", "requests for a promotional list for a product that is not promoted were")} refused, each one recorded in the audit log with who asked.`
    }</p></div>`
  );
}

/** Section 5's last word: what the operator's own sending tool sent, read against who was held back. */
function sendsParagraph(doc: PackDocument): string {
  if (doc.sends === undefined) return "";
  if (doc.sends === null) {
    return `<p data-pack="sends">No file of messages sent covers this month, so this pack cannot say whether a message reached a player who was held back.</p>`;
  }
  const s = doc.sends;
  const parts = [
    s.byKind.locked ? `${n(s.byKind.locked)} locked` : "",
    s.byKind.self_excluded ? `${n(s.byKind.self_excluded)} self-excluded` : "",
    s.byKind.no_consent ? `${n(s.byKind.no_consent)} with no marketing consent` : "",
  ].filter(Boolean);
  return (
    `<p data-pack="sends">The operator's sending tool sent ${plural(s.messages, "message", "messages")} in the month, by its own file. ` +
    (s.reached === 0
      ? "None reached a player who was locked, self-excluded or without marketing consent when it was sent.</p>"
      : `${plural(s.reached, "message", "messages")} reached a player held back when it was sent: ${parts.join(", ")}. A message can count under more than one. Each is named on the Messages sent screen.</p>`)
  );
}

/** The pack as a page of its own, for printing and for keeping. The fragment inside is untouched. */
export function standalone(fragment: string, title: string, o: { print?: boolean } = {}): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>body{margin:0;background:#e9e6df;padding:24px 12px}@media print{body{background:#fff;padding:0}}</style></head><body>${fragment}${o.print ? "<script>window.addEventListener('load',function(){window.print()})</script>" : ""}</body></html>`;
}

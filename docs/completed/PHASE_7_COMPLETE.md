# Phase 7 complete: The evidence pack and the audit log

Shipped 2026-12-04. Goal: the document an operator hands to its board.

## What shipped

**The pack (`/evidence`, `/evidence/[month]`).** One pack for each month that has a weekly list.
It is a four page document sheet, black on white in either theme:

1. Operator and licence number, the period, a four figure summary, what the imported files
   cover, and players flagged by level for each week, with the different players in the month.
2. Time from flag to first action by level (median and longest), and actions by type.
3. Self-exclusions requested in the month and whether each was applied the same day, cooling-off
   breaks, and promotions withheld by the lock for each week by reason.
4. Rule set versions in force, rules not used and why, the imports covering the period, and the
   signature block.

Every page carries the operator, the licence number, the sample notice and "Page n of 4". A week
belongs to the month its Monday falls in. The pack holds counts only: no player code is in it.

**Every figure is a query.** `lib/pack/figures.ts` works the whole document out from the stored
records each time a draft is opened. Nothing is kept until signing.

**Generate, review, sign.** A protection officer or an operator admin generates a pack. Only a
protection officer signs. Signing asks once more, says it cannot be undone, then stores the
document's HTML and its SHA-256 hash with the signer's name and the time. No code path writes to
a signed pack. Each time a signed pack is shown its stored HTML is hashed again, and the screen
says "Unchanged since signing" only if it still matches. A draft for a month that has not ended
says which days a signature would leave out.

**Print.** "Print or save as PDF" opens the document as a page of its own
(`/evidence/[month]/document`) and asks the browser to print it: A4, no margins added, level
marks drawn with borders so they print without background colours.

**The audit log (`/audit`).** Who did what, about what, newest first, in words. Filter by what
was done and by who, search by player code or month, 50 to a page. The export is a CSV of what
the filters show, with formula-safe cells, and it writes its own `audit.exported` entry. New
entries this phase: `pack.generated`, `pack.signed` (with the hash), `audit.exported`.

**The sample operator** now carries licence number `SAMPLE-0000` and "Sample licensing board"
(migration `0006_packs.sql` and the seed).

## Proof

- `npm test`: 147 unit tests pass. New in `tests/unit/pack.test.ts`: months and their weeks,
  the document renders the same bytes from the same figures, has four pages, escapes every value,
  holds no player code, and every audit action has a label.
- `npx playwright test` on the production build: 78 pass. `tests/e2e/evidence.spec.ts` (6 tests)
  on the 300 player set:
  1. A retention lead is refused on both screens and both file routes (403). A viewer reads but
     has no generate button. An admin generates, and has no sign button. Audited.
  2. The draft has four pages, each with the operator, `SAMPLE-0000`, the sample notice and its
     page number. Each week's counts by level, the different players, the flags and the
     exclusions match plain SQL. None of the 300 player codes is in the document. After one
     action is recorded the draft says 1 acted on and "3 days 8 hours".
  3. The sign dialog is opened as the protection officer, the demo member is switched to the
     admin in another tab, and the server refuses the signature. Signed properly, the stored
     hash is the SHA-256 of the stored HTML, the screen shows it, and the audit entry carries it.
  4. After signing, a second action is recorded and all six files are imported again through
     the real pipeline. The signed pack still says 1, its HTML and hash are unchanged byte for
     byte, the document route serves exactly the stored HTML, and Chromium prints it to a PDF of
     exactly 4 pages (`screenshots/phase-7/07-signed-pack.pdf`).
  5. The audit screen shows labels and never raw codes, filters by action and by person,
     searches through the form, pages at 50, and the export holds the filtered rows and is logged.
  6. No sideways scroll at 1280, 820 and 360px. In dark the sheet is still white with black ink.
- **On the full sample (5,000 players)**, viewed on the production build: November 2026 has 5
  weekly lists, 21 different players flagged (0 Act now, 8 Concern, 13 Watch), 28 flags, 7
  self-exclusions requested (6 applied the same day, 1 a day later), at most 55 players locked
  in a week. It prints to 4 pages.
- Viewed in light and dark, with the sign dialog: `screenshots/phase-7/`.

## Choices made here

- **A week belongs to the month its Monday falls in.** Week 49 (from Mon 30 Nov) is in November.
- **An admin may generate, only a protection officer signs.** One signature, no countersign.
- **A signed pack cannot be unsigned or regenerated.** A correction would need a new kind of
  record (a superseding pack). Not built.
- **The pack says what the files do not cover.** The sample data ends Sun 29 Nov, so the
  November pack says it does not cover the whole month.
- **The hash is of the document fragment as stored**, UTF-8, SHA-256. The printed page wraps
  that fragment in a plain HTML shell.
- **Licence number and board are text on the organisation.** Editing them is Settings, Phase 9.

## What could not be proven

- **What a board or regulator actually asks for.** The sections follow the roadmap. No real
  board has read one. This is an open question in ROADMAP.md.
- **Print on browsers other than Chromium, and on a real printer.** The four pages are counted
  from Chromium's PDF only.
- **That four pages always holds.** Pages are fixed at A4 and cut what overflows when printed.
  A month with many rule set versions or many more imports than the sample would overflow page 4.
  Nothing detects that yet.
- **The server's refusal to generate** for a viewer is covered by the missing button and the
  role check in the action, not by a forged request. The refusal to sign is proven.
- **Paging in the audit test** uses sixty entries written straight to the table, not sixty real
  page views.
- **On a phone the pack's wide tables scroll inside the sheet.** It reads, but it is a printed
  document shown small, not a phone layout.
- **The exclusion figures read the newest players file**, as in Phase 6: a draft can move when
  that file changes. A signed pack does not.
- **The signature is a name and a time from the demo role switcher.** There is no real sign-in
  until the Legal gate, so it proves the mechanism, not identity.

## Next

Phase 8: the Rules screen, message drafts, plain-language filters.

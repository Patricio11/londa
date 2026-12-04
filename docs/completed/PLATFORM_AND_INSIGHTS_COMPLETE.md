# Before Phase 9: the platform owner, deadlines, results in rand, charts, games and downloads

Shipped 2026-12-04, at the owner's request, before Phase 9. It answers the owner's notes on the
limits of the trust work and the questions put to them.

## 1. The platform owner grants what an operator cannot do alone

The owner's rule: nobody but the platform owner reaches the database, and where Londa says
"never", an operator can ask the platform owner instead.

- A new role label, **Platform owner** (`platform_admin`), and a member in the sample: Ayanda N.
  The platform owner sees no player, no Desk, no week and no import line. Their only screen is
  **Requests to decide**. Signing in at `/` takes them there.
- **Reopen a frozen week.** An operator admin asks from the Desk, under a frozen week, with a
  note of at least 10 characters. The platform owner grants or declines, with a note. A granted
  week can be scored again until the end of the calendar week of the grant, then freezes again.
  The operator admin presses **Score Week N again**. A declined request shows its note on the Desk.
- **Re-issue a signed pack.** A protection officer asks from a signed pack, with a note. When it
  is granted, the signed document is copied unchanged, with its hash, into `pack_issues`, and the
  pack becomes a draft to review and sign again. The pack page lists every earlier signed issue,
  and each opens exactly as it was signed. The seal check reads the kept issues too.
- **Requests** (`/requests`): an operator admin and a protection officer see their operator's
  requests. Only the person who asked can withdraw one, and only while it waits. One request
  waits at a time for the same week or month.
- Asked, granted, declined and withdrawn are each written to the operator's audit log with who
  did it and the note. A role that tries what it may not is refused, and the refusal is logged.
- **What stays "never", even for the platform owner:** the audit log. Its seal is what lets a
  regulator rely on everything else, and a log that one person can change proves nothing. The
  database refuses to change or remove an entry whoever asks. The owner confirmed this on
  2026-12-04.

## 2. A deadline for every level on Protect

No regulator sets a number of hours. The UK Gambling Commission asks licensees to act "in a
timely way" once harm is identified, and more strongly as the signs grow (customer interaction
guidance, requirements 7 and 8). Londa sets three deadlines, tightest where the harm is
greatest, in South African working days from the Monday the list is for:

| Level | First action within |
|---|---|
| Act now | 1 working day |
| Concern | 3 working days |
| Watch | 5 working days |

Weekends and South African public holidays are not working days (a Sunday holiday moves to the
Monday; Good Friday and Family Day follow Easter). `lib/work/clocks.ts`.

- Every Protect row has a clock: due by a day, due today, overdue by N working days, acted on
  time, or acted N working days late.
- The Desk's Overdue tray uses the deadlines, and has a **Due today** list.
- Protect results count first actions on time, late, past the deadline with none, and not yet
  due, with a stacked chart week by week.
- The pack's "Time from flag to first action" table has an **On time** column, and its note
  states the deadlines.

## 3. What keeping a player is worth, and whether it is chance

- **Worth**, as the owner set it: a player's average deposits over the 14 days after contact.
  The 14 days run from the Monday of the list's week for both groups, so the comparison group,
  which is not contacted, is measured the same way. The gap in average deposits, times the
  players open to contact, is what the contact is worth in rand.
- **Chance**, in words: Fisher's exact test for "bet again within 14 days" and a seeded
  permutation test for the rands (`lib/results/chance.ts`). The screen says "A gap this size
  would turn up by chance about 1 time in 8. It could well be chance: more weeks will tell", and
  never shows a bare p-value.

## 4. Charts

- One chart palette, checked with the colour-vision validator in both themes: keep, protect,
  blue and muted (`app/globals.css`, `--viz-*`). The brand's ochre and clay failed as a pair, so
  they are not chart colours.
- `TrendChart` (lines, columns, stacked), `BarList` (ranked or either side of zero). Every chart
  has a crosshair readout, arrow keys, a legend for two or more series, a sentence for screen
  readers and **Show the figures**, a table of the same numbers. There is never a second axis:
  Keep and Protect are two small charts side by side.
- Where they are: the Desk (players on Keep and on Protect over 14 weeks), Keep results (bet
  again and deposits, open against comparison, over rolling four-week windows), Protect results
  (first action against the deadline), and the player page (games).

## 5. The games a player plays

On the player page, under the trace: the games played most and least, the one lost most on and
the one won most on, with bars for stakes and for net result (lost in one colour, won in
another). From the bets file's market group (PSL, EPL, URC Rugby, the Lunchtime and Teatime
draws, SA Lotto, Powerball, virtual sports and others). `lib/work/games.ts`.

## 6. Downloads: PDF, Excel or CSV

One **Download** menu in three places. Each download goes through the same role check and, for
a promo list, the same locks, and each is written to the audit log with its format.

| Where | PDF | Excel | CSV |
|---|---|---|---|
| Audit log (filtered or whole) | A4 across, with the seal of the newest entry | each entry with its seal | each entry with its seal |
| Promo list | A4, codes six across | the codes under the list's name | one column, `player_code`, for the CRM |
| Evidence pack | the stored document on four A4 pages: a signed pack's PDF is the signed document | one sheet per table | the tables, one after another |

- Excel is written by Londa itself (`lib/export/xlsx.ts`): a bold header row that stays in view,
  a filter on every column, widths that fit, figures stored as numbers, printing one page wide.
  No formula is ever written. CSV cells that start with `=`, `+`, `-` or `@` get an apostrophe.
- PDF is printed by a headless Chromium (`lib/export/pdf.ts`) with Londa's own fonts inside the
  file. Columns share the width and long values wrap, so nothing runs off the page. A server
  without the browser says so in words and offers the browser's print, Excel and CSV.
- The menu fetches the file first, so it shows "Making the PDF" and, when the server refuses
  (for example a promo list on stale data), the server's own sentence.
- **Print** on the pack is still there, for the browser's own print.

## 7. The assistant's key

Put `OPENAI_API_KEY=...` in `.env` at the root of the project (and in the production
server's environment), restart, then an operator admin switches the assistant on at
**Rules, Assistant**. Without both, the product is whole and the assistant is off.

The owner chose OpenAI for now (2026-12-04). The model is `gpt-4.1-mini` unless `OPENAI_MODEL`
names another. With no OpenAI key and an `ANTHROPIC_API_KEY`, Claude answers instead. Either
way the model is given the builder's fixed choices and the question, never a player, and its
answer must fit a strict schema and is read again by the builder's own parser
(`lib/ai/filters.ts`). The OpenAI call is tested against a stand-in, and was tried once with
the owner's key on 2026-12-04 with `gpt-4.1-mini`: "Very likely Keep players who bet on sports"
gave Keep, sports, very likely; "active in the last 30 days who play lucky numbers" gave the
30-day source and lucky numbers; "spent over R10 000 last month" came back as not understood,
so the builder says the filters cannot express it.

## Proof

- `npm test`: 180 unit tests pass. New: `tests/unit/export.test.ts` (formats, CSV that runs no
  formula, a workbook read back as a zip with every checksum, sheet names), the pack's tables read
  back in `tests/unit/pack.test.ts`, and the deadline tests in `tests/unit/work.test.ts`
  (holidays, Easter, a Sunday holiday).
- `npx playwright test` on the production build: 94 pass. New: `tests/e2e/platform.spec.ts`, 3
  tests on the 300 player set:
  1. A frozen week: an operator admin asks (a note under 10 characters cannot be sent), a
     protection officer sees it and cannot withdraw it, a retention lead does not see requests.
     The platform owner lands on Requests, has no Desk, declines with a note that the Desk then
     shows, and grants the second request. The week says it is reopened until Sunday, is scored
     again, and the week before stays frozen. A third request is withdrawn. The audit log holds
     the six steps in order, each with who did it.
  2. A signed pack: the re-issue is asked and granted, the pack is a draft again, the kept issue
     is byte for byte the signed document with the same SHA-256, it opens on its own address, and
     the seal check still holds.
  3. Downloads: the audit log, the pack and a promo list in PDF, Excel and CSV. Names, the first
     bytes of each file, four A4 pages in the pack PDF, a sheet per table, CSV headers, the codes
     in the workbook, the export count and an audit entry per download with its format. The menu
     fits at 360px.
- Changed tests: the Desk on Thursday of Week 49 now counts the Act now and Concern players as
  overdue (Concern was due Wednesday), and the phone's More sheet has Requests.
- Viewed in a browser at 1280px and 360px, light and dark: the requests page for the platform
  owner and for an operator, the ask and grant dialogs, the Desk under a frozen and a reopened
  week, the pack with an earlier signed issue, the download menus. No sideways scroll, no
  console error. Screenshots: `screenshots/platform/`.
- Every file downloaded and looked at: the PDFs drawn to images, the workbooks opened in
  Microsoft Excel 16 and printed by Excel (whole numbers as 1 234, columns fit one page wide,
  long notes wrap, the header stays in view).

## What could not be proven, and limits

- **PDF on a production server.** PDFs need Chromium on the server: `npx playwright install
  chromium` (and on Linux, `npx playwright install-deps chromium`). It is proven here on Windows
  with the browser the tests use. A host that cannot run a browser gets the sentence, not a file.
- **Excel opened by Excel.** The three workbooks were opened by Microsoft Excel 16 on this
  machine, with alerts off, and printed to PDF with their sheets, filters and frozen headers. Alerts
  were off, so a silent repair would not have been seen. Google Sheets, Numbers and LibreOffice were
  not tried.
- **The 14-day worth is deposits, not profit.** It says what kept players put in, not what the
  operator kept after winnings and bonuses. The deposits file has no stake-to-payout link to say
  more.
- **The chance sentences need weeks.** On the sample most gaps "could well be chance": the
  comparison group is small by design.
- **Deadlines are Londa's, not a regulator's.** They are set from the UKGC's guidance on
  timeliness and stated in the pack so a reader knows the standard used.
- **A reopened week freezes again at the end of the week it was granted in.** If the corrected
  file is not imported by then, the operator asks again.
- **The platform owner here is a member of the sample operator.** Real platform accounts that
  sit above every operator come with Phase 10.

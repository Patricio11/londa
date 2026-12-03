# Phase 1 complete: The sample bookmaker and the import

Shipped 2026-12-03. Goal: a believable operator's files exist, and the real import pipeline reads
them.

## What shipped

**1.1 The generator (`lib/sample/`)**

- Deterministic from a seed. Each player has their own random stream, so changing the number of
  players does not change the players that already exist.
- `npm run sample:generate` writes six files to `sample-data/` (ignored by git, rebuilt on
  demand): players, deposits, withdrawals, bets, bonuses, limits, plus `manifest.json`.
  Options: `--seed`, `--players`, `--weeks`, `--end`, `--out`.
- Shape: most players small and occasional, a weekend football rhythm, daily lucky numbers
  regulars, month-end and mid-month deposit bumps, vouchers and instant EFT as the main methods,
  a share of failed deposits. A ledger keeps each player's balance honest: nobody bets or
  withdraws money they do not have.
- 21 planted players (`P-90001` onward), one per pattern in the roadmap, each listed in the
  manifest with what it should trigger. Every signal that is switched on has at least one. P9
  and P10 are off and have none.

**1.2 The import pipeline (`lib/import/`)**

- Streaming all the way: the upload is written to `.londa/staging/` as it arrives (with a
  sha256), and parsing reads it row by row. No file is held whole in memory. Cap: 500 MB.
- Column matching by name, shown for confirmation, saved per operator and file kind. From the
  second file of a kind onward, a file whose headers fit the saved mapping goes straight to the
  check.
- Validation with Zod: types, ranges, ISO times with an offset, known values, and ids that
  repeat inside the file. A bad row is set aside with its line number, its reason and its raw
  content. It never stops the good rows.
- PII guard, twice: by column name at upload, and by what the values look like during the check
  and again during the commit. A file with a name, a 13-digit SA ID number, a phone number or an
  email address is refused, the column is named, the staged file is deleted, and nothing is
  saved. Refusals are audited (`import.refused`).
- One transaction per file. Rows are upserted on their own ids, and only when something differs,
  so importing the same file again adds 0 and changes 0.
- The `imports` record: who, when, file name and hash, kind, rows read, added, updated, set
  aside, the date range covered, the mapping used, and the status
  (uploaded, checked, committed, refused, abandoned). Commits are audited (`import.committed`).
- Only an operator admin can import. The upload route and every action check the role on the
  server.

**1.3 Imports screens**

- `/imports`: the history. `/imports/new` and `/imports/[id]`: the four steps
  (Upload, Match columns, Check, Commit), with a refusal screen and a way to discard a file
  before it is committed.
- Every control is from `components/ui/` (new: Select, FileDrop, Steps, LedgerLine,
  HiddenField). No browser default control is on screen.
- The freshness line reads the newest committed import.
- On a phone the history table becomes a stack of cards, and the steps wrap.

## Proof

Run on the production build (`npm run build`, then `npm run start` on port 3210), clock fixed at
Thu 3 Dec 2026 08:00 SAST.

- `npm run typecheck`, `npm run lint`: clean.
- `npm test`: 10 files, 75 tests, all pass. New: `tests/unit/sample.test.ts` (same seed gives the
  same files, balances never go negative, all 21 planted patterns present with their expected
  shape) and `tests/unit/import.test.ts` (mapping, validation, the PII guard, duplicate ids).
- `npm run test:e2e`: 18 tests, all pass. The ten in `tests/e2e/imports.spec.ts`:
  1. The history starts empty and says what will appear.
  2. All six generated files (300 players, 14 weeks) import through the screens. The row counts
     in the database match the files, and six commits are in the audit log.
  3. The freshness line reads "Data to Sun 29 Nov · imported today".
  4. The same deposits file again: straight to the check, a note that this exact file was
     already imported, then added 0, changed 0.
  5. A file with a `cell_number` column is refused, and the column is named.
  6. A phone number under a column called `extra` is refused by what is in it. Both refusals
     left no rows and no staged file.
  7. A file with four bad rows: two good rows commit, four are set aside with reasons.
  8. A file Londa cannot recognise says so, and can be discarded.
  9. A protection officer gets a 403 from the upload route and a "not part of your role" page.
  10. The history lists every file, and `/desk`, `/imports`, `/imports/new`, a committed import,
      a refused import and `/players` have no sideways scroll at 1280, 820 and 360 pixels.
- Screenshots are written to `screenshots/phase-1/` when the tests run (the folder is not in
  git): `1-upload`, `2-match-columns`, `3-check`, `4-committed`, `5-same-file-again`,
  `6-refused-by-name`, `7-rows-set-aside`, `8-history`, `9-history-phone`, `10-committed-phone`.

**The full development set, from the command line** (`npm run sample:generate`, then
`npm run sample:import`, which uses the same check and commit code as the screens):

| File | Rows | First import | Second import |
| --- | ---: | --- | --- |
| players | 5 000 | added 5 000, 0.7 s | added 0, updated 0 |
| deposits | 50 639 | added 50 639, 3.2 s | added 0, updated 0 |
| withdrawals | 8 204 | added 8 204, 0.6 s | added 0, updated 0 |
| bets | 362 755 | added 362 755, 39.0 s | added 0, updated 0 |
| bonuses | 629 | added 629, 0.2 s | added 0, updated 0 |
| limits | 46 | added 46, 0.1 s | added 0, updated 0 |

Nothing was set aside. The data runs Mon 1 Jun to Sun 29 Nov 2026 (26 weeks). Generating the set
takes about 5 seconds. The 20 000 player demo set generates in about 9 seconds (1 436 000 bets).

## Found and fixed on the way

- Saving set-aside rows crashed in the browser test, because Drizzle replaces the database
  driver's JSON handling. The rows are now written as text with a cast. The test that found it
  stays.
- On a phone, a refused file showed labels with nothing beside them. Empty cells are now hidden
  in the card layout.

## What could not be proven

- The 20 000 player set was generated but not imported. Going by the 5 000 set, its bets file
  would take about two and a half minutes. No test covers it.
- The full 5 000 player set was imported from the command line, not through the browser. The
  browser tests use a 300 player set. The code path after upload is the same.
- The 500 MB cap and a very large upload through the browser were not tried.
- CI has still never run on a server: the repository has no remote.
- The planted players are checked for their shape in the files. Whether the engine flags them
  correctly is the job of Phase 3.
- The history is ordered newest first by upload time. With the test clock fixed, every row has
  the same time, so that order is not shown by the screenshots.

## Next

Phase 2: the player record and the Players screen.

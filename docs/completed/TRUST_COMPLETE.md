# Three things to rely on: the sealed log, frozen weeks, the player timeline

Shipped 2026-12-04, after Phase 8, at the owner's request. Each makes a claim Londa already
made something a stranger can check.

## 1. The audit log is sealed

- Each entry carries a seal: the SHA-256 of the seal before it and the entry's own fields. The
  database writes it in a trigger as the row is added (`db/migrations/0008_seal_and_freeze.sql`),
  so every writer is sealed, whatever code or person it is. One writer at a time for an operator.
- The database refuses to change, remove or truncate an entry.
- `/audit` shows the seal of the newest entry and has **Check the seal**. The check works every
  seal out again and names the first entry that does not hold: one changed after it was
  written, or one beside a removed or added entry. The check is itself an entry.
- A signed pack prints how many entries the log held and the seal of the newest. The check also
  says when a signed pack's seal is no longer in the log.
- The export of the log carries each entry's seal.

## 2. Frozen weeks

- A week's lists can be scored again during the calendar week they were first built in, because
  the files of one import land one after another. Once that week is over the week is frozen:
  `runWeek` returns what is stored and writes nothing (`lib/run/frozen.ts`, `lib/run/run.ts`).
- A frozen week keeps its players, reasons and rule set version through any later import or
  rule change. The Desk, Keep, Protect and the player page say so under a frozen week.
- "Scored the weekly lists" in the audit log counts the weeks scored and the frozen weeks left
  alone.
- This answers the question Phase 8 left open: past weeks keep the rules they were scored with.

## 3. The player timeline

- On the player page, under the trace: every week the player joined, moved on or left a list
  with the reasons and the rule set version, every lock and release, every contact, action,
  review and owner change, and every opening of the page or refusal.
- Nothing is stored for it. It is read from the runs and the audit log (`lib/work/timeline.ts`).
- Each role sees its part. A retention lead sees the Keep side and not who opened the page. The
  reduced page of a locked player has no timeline. "Access" is for those who read the audit log.

## Proof

- `npm test`: 171 unit tests pass. New: `tests/unit/frozen.test.ts`.
- `npx playwright test` on the production build. New: `tests/e2e/trust.spec.ts`, 3 tests on the
  300 player set:
  1. The timeline of a player the rules locked shows the join, the lock by "Londa" and the
     visit. A review placed appears with its note. The count of entries equals the audit rows
     about the player plus the list changes. The views narrow it. No sideways scroll at 360px.
     A retention lead gets no timeline on the locked player, and on a Keep player sees no
     Protect entry and no access entry, even with the address typed by hand.
  2. Thirteen weeks are made a week old, the rules change to version 2 with Rhythm break off,
     and the weeks are scored again. Weeks 48 and 36 are identical to the last flag and still
     at version 1. Week 49 is at version 2 with no Rhythm break flag. The audit entry says one
     week scored, thirteen left alone. The screens mark the frozen week and not the open one.
  3. Every entry points at the seal before it. An update, a delete and a truncate are refused
     by the database. The check says intact. With the guard switched off by hand, one changed
     entry is found and named by time, actor and action. Put back, the log is intact again. A
     removed entry is found. With the end of the log cut off, the chain that is left holds but
     the check reports that the signed pack's seal is gone.
- The migration was run on the full sample with 26 entries already in the log: all were sealed
  in order and the check passes.
- Viewed in light and dark, and at 360px: `screenshots/trust/`.

## What could not be proven, and limits

- **A log sealed again from end to end.** Someone with the database password who changes an
  entry and then works out every later seal again is caught only by a seal kept outside the
  database: a signed pack on paper, or an exported file. With no signed pack after the changed
  entry, nothing catches it. Sending the seal out daily is in the roadmap (Phase 14).
- **The check runs in the same database it checks.** It has not been run by a separate program.
- **How long the check takes on a large log.** The largest log checked held a few hundred entries.
- **Freezing goes by the calendar week.** An import begun on a Sunday night and finished on the
  Monday leaves the earlier weeks frozen with half the files. Answered since: an operator admin
  asks the platform owner, with a note, to reopen it (`PLATFORM_AND_INSIGHTS_COMPLETE.md`).
- **A correction to old data does not reach a frozen week.** The trace on the player page shows
  the corrected data. The list shows what staff saw.
- **The timeline shows the newest 80 entries.** It now names the owner a row was given to.

# The audit log made complete

Shipped 2026-12-04, after Phase 8. The owner's rule: every action is recorded with who did it.

## What is now written to the audit log

| What happened | Recorded as | Who |
|---|---|---|
| A file is uploaded | Uploaded a file | the member |
| An import's columns are reopened | Went back to an import's columns | the member |
| An upload is discarded | Discarded an upload | the member |
| An import is committed | Committed an import | the member |
| The weeks are scored, after an import or by hand | Scored the weekly lists, with the weeks, the rule set version and the new locks | the member |
| The rules lock a player at Concern or Act now | Locked a player, with the week and the rule set version | Londa |
| A player page is opened | Opened a player page (once a visit, not when a page is loaded ahead of a click) | the member |
| A contact, an owner, a review, a release | as before | the member |
| A list is previewed, saved or exported | as before | the member |
| A pack is generated or signed | as before | the member |
| A pack is opened to print | Opened an evidence pack to print, signed or draft | the member |
| The rules change, a setting changes | as before, with the note and the changes in words | the member |
| The assistant is asked for filters | Asked the assistant for filters, with the question and what came back | the member |
| The audit log is exported | as before | the member |
| Anything is refused for a role, a lock, consent or a release asked too early | Was refused, with the reason given | the member |

The lock rows are written in the same transaction as the lock, so a lock cannot exist without
its record.

## Also fixed here

- A player page loaded ahead of a click wrote an "Opened a player page" row nobody had asked
  for. Those requests are no longer recorded.
- "Bring up to date" rebuilt the model but did not score the weeks again. It now does both.
- The "Version N is saved" line on Rules was wiped an instant after it appeared. It now stays.

## Proof

- `tests/unit/audit.test.ts`: every exported server action and every file route must write a
  record, and every action has plain words. Adding one without a record fails the build.
- `tests/e2e/audit.spec.ts` (4 tests) on the production build: an import leaves the upload, the
  commit, the scoring and one "Locked a player" row for each lock in the table; a visit to a
  player page writes one row; refusals for a role, a lock and the file routes are in the log;
  opening a pack and discarding an upload are in the log; no raw action name reaches the screen.
- 167 unit tests and 88 browser tests pass. A crawl of every screen as each of the five members,
  at 1280 and 360px, found no error, no broken text and no sideways scroll.

## What could not be proven

- **That the log cannot be altered.** Answered later the same day: the log is sealed and can be
  checked. See `TRUST_COMPLETE.md` for what the seal does and does not catch.
- **Reads of lists.** Opening the Desk, Keep or Protect is not recorded row by row, by design
  (ROADMAP Phase 1): it would bury the entries that matter.
- **Sign-in and sign-out.** There is no real sign-in yet. The demo switcher is recorded.

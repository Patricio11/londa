# Phase 4 complete: The Desk, the two lists, the player page

Shipped 2026-12-03. Goal: the daily work, on screen.

## What shipped

**The player row (`components/work/`)**, built once and used on the Desk and both lists: the
margin with one mark per step of the level, the player code, the first reason in full with
"+1 more", the level word, the lock tag, last active, the owner, and one action. The row lays
itself out by its own width, not the screen's: columns on a full list, stacked in a half-width
tray and on a phone.

**The Desk (`/desk`)**: the ledger line (to keep, to protect, locked, contacted of those open
to contact, overdue), the Keep and Protect trays with the first ten rows each, Locked this
week, Overdue, and last week in one line. On a narrow screen Protect comes first.

**Keep and Protect (`/keep`, `/protect`)**: the full list for the week, 50 to a page, with
filters that live in the address. Keep filters by level, product, reason, owner and contacted.
Protect filters by level, reason, owner and status (open, in hand, reviewed), is sorted by
level and then by who has not been acted on, and has no offer field and no comparison group.

**The player page (`/players/[code]`)**:

- The head: code, lock tag with its reason, registered, last active, products, consent state,
  and where the week's run left the player.
- **The trace**: every deposit, bet, win, withdrawal, bonus and limit change in the files,
  newest first, for 30, 90 or 180 days. Each flag is written in the margin beside the rows
  that raised it. The balance column is headed "Est. balance" and is worked out row by row the
  same way the model does. When a flag is about a day nothing happened on (the usual market
  was missed), the trace writes that day in so the flag has a row to sit beside. When no row
  in the range sits behind a flag, the trace says so.
- The reasons in full. Each opens to its rule id and name, the rule set version, whether it is
  marked serious, the threshold in words written from the stored rule set, and the day it was
  seen. A Keep rule held back by quiet after harm is named, for those who may read Protect
  reasons.
- The action log, newest first: who, when, what, and the note or the offer.
- Deposits per week for twelve weeks as thin bars, with the player's own usual range (the
  lowest and highest week of their six baseline weeks) as a band. Each bar gives its figure on
  hover and focus, and the figures are also read out as a list.
- Opening the page writes a `player.opened` audit row, and the foot of the page says so. The
  render that follows a saved action is the same visit and is not written twice. Links to
  player pages are never fetched ahead of a click, so only a real opening is audited.

**The work (`app/(app)/work/actions.ts`, migration `0004_work.sql`)**:

- Assign an owner to a row. Only someone who works that list can own a row on it.
- Mark a Keep player contacted: a channel and what was offered. It goes through
  `promotable()`, so a locked player or one with no marketing opt-in is refused by the server.
- Record an action on a Protect player: one of the seven fixed actions and a required note.
- Every one checks the role on the server, checks the player is on that week's list, is
  audited, and shows on the Desk, the lists and the player page without a reload.
- Work is recorded on the newest week only. Earlier weeks can be read.

**The week picker** moves the Desk, both lists and the player page to an earlier run. The page
then shows the record as that week saw it: that run's flags, and a trace that ends on that
week's Sunday.

**What each role sees**, decided on the server before anything is sent:

- Retention lead: Protect rows carry the code, the level and the lock tag, with no reason and
  no action. A locked player's page is the head and the kind of lock, with one line saying why
  the rest is not shown. The trace, the chart, the reasons and the log are not in the response
  at all. Any other player's page has no Protect reasons and no Protect marks in the trace.
- Viewer: the Desk shows both trays with codes and reasons, no row is a link, there is no
  action anywhere, and the player page, Keep and Protect are refused.
- **Locked players are not on the Keep list.** A Keep player with no marketing opt-in stays on
  it, marked "No marketing consent", with no contact action.

New components, all custom: `PlayerRow`, `WorkRows`, `RowActions`, `FilterBar`, `ListScreen`,
`Trace`, `RhythmChart`, `TextArea`, `Disclosure`, `Segmented`.

## Proof

Production build (`npm run build`, then `npm run start` on port 3210), clock fixed at Thu 3 Dec
2026 08:00 SAST.

- `npm run typecheck`, `npm run lint`: clean.
- `npm test`: 12 files, 114 tests pass. The 11 new ones in `tests/unit/work.test.ts` cover
  overdue (from the third working day, Act now only, ended by an action, weekends not
  counted), the running balance of the trace, which rows each flag marks, the missed days
  written in, the weekly totals, and the threshold wording for every signal that is on.
- `npm run test:e2e`: 53 tests pass. The 12 new ones in `tests/e2e/work.spec.ts`, on a 300
  player set imported through the real pipeline:
  1. The Desk shows the week: counts that match the database, the planted row with its reason,
     level and lock tag, Protect sorted by level, Locked this week, last week's line.
  2. **The "done when"**: from the Desk, a click on a Protect row opens the player page. The
     flag "Withdrawal reversed" sits beside exactly two rows, the two cancelled withdrawals,
     and beside no other row. The reason opens to "P4 Withdrawal reversed, rule set version 1"
     and "2 or more withdrawals cancelled by the player in 14 days." One audit row is written.
     An action is recorded (an empty save is refused, then a save with no note), the log shows
     it at once, and back on the Desk the row reads "In hand", with no page reload anywhere on
     the way. A second action recorded from the Desk itself turns its row to "Reviewed" in
     place.
  3. The range moves between 30, 90 and 180 days, the two missed days are written into the
     trace, and the newest row's balance equals the model's latest estimate for that player.
  4. A Keep player is marked contacted, the row and the Desk count change, the player page
     logs the offer, and the player with no consent has no contact action.
  5. An owner is assigned (only Protect workers are offered), stored, audited, filtered on,
     and taken off again. Protect has no offer field and no comparison group.
  6. No locked player is on the Keep list. They are on the Desk and on Players with the tag.
  7. The retention lead: no Protect reason in the page source, a reduced page for two kinds of
     lock with the audit row marked reduced, and for a player on both lists a trace with the
     Keep mark and no Protect mark. The operator admin sees both on the same page.
  8. **The server refuses a role, even from a page that still shows the button**: a dialog
     opened as a protection officer is saved after the signed-in person became a retention
     lead. Nothing is stored and nothing is audited.
  9. The viewer: codes and reasons on the Desk, no link to a player or a list, and the player
     page, Keep and Protect refused with no audit row.
  10. The week picker: Week 48 on the Desk with no actions, the week kept in the address, the
      planted quiet-after-harm player at Concern in Week 45 and on neither list this week.
  11. A code nobody has is answered plainly and not audited.
  12. No sideways scroll on the Desk, both lists and two player pages at 1280, 820 and 360
      pixels. On a phone Protect is above Keep and the trace keeps its margin.
- Screenshots are written to `screenshots/phase-4/` (not in git), numbered 1 to 14.
- Three existing tests in `shell.spec.ts` that described the old empty Desk were brought up to
  date.

**The full development set** (5 000 players) was looked at by hand in the browser: Week 49 has
270 to keep, 11 to protect, 46 locked and 120 open to contact, and the Desk, both lists and
the player page render it.

## Found and fixed on the way

- **A refused save emptied the dialog.** After the server refused a save (no note), the action
  already chosen was lost, so the next save was refused again for a different reason. The
  browser test found it. The dialogs now hold their own fields and send the form by hand.
- The row was laid out by the width of the screen, which squeezed the reason inside the
  half-width trays. It now goes by its own width.
- The roles table lets a viewer see codes and reasons on the Desk. The first version hid both
  trays from a viewer. Now everyone who sees the Desk sees both trays, and only the links and
  the full lists follow the role.

## Choices made here

- **Overdue**: an Act now row with no action is overdue from the third working day of its
  week. Monday and Tuesday are the two working days. Public holidays are not known and count
  as working days.
- **Locked this week** lists players who are locked for this week's run and were not at
  Concern or Act now in the week before, and exclusions applied in the last seven days.
- **Open to contact** is on Keep, not locked, with a marketing opt-in.
- A Protect row is "in hand" after any action and "reviewed" when the newest action is
  "Reviewed, no action needed".
- For P7 (stakes climbing) the trace marks the bets at or above twice the usual stake, not
  every bet in the 14 days. For P1 (deposits climbing) it marks every deposit of the four
  weeks.
- The trace of the current week runs to today. The trace of an earlier week ends on the
  Sunday its lists were built from.
- A contact and an owner are per week. The action log on the player page shows every week.

## What could not be proven

- **Overdue has never been seen on screen.** No planted player reaches Act now, and neither
  does anyone in the 5 000 player set, so the Overdue tray and the clock mark in the margin
  have only been tested as arithmetic.
- The lock is still worked out on each page from the run and the players file. The lock that
  persists until released, the lock history and "under review" are Phase 5. So "Locked this
  week" compares two runs and cannot show a release.
- The retention lead's reduced page was checked for Protect locks and self-exclusion. A break
  that is running uses the same branch and was not opened in a test.
- The server refusal was proven for recording a Protect action. Marking contacted and
  assigning an owner have the same check in the code, and their refusals were not driven from
  a stale page.
- A trace of 180 days for the busiest player in the full set was not timed. The trace is not
  paged: every row in the range is sent.
- The Desk loads the whole of both lists to show ten rows and the counts. On the full set it
  answers quickly by eye, and it was not measured.
- Print styles for the player page and the lists (DESIGN.md) are not done.
- The 20 000 player set was not imported, scored or opened.
- CI has still never run on a server: the repository has no remote.

## Next

Phase 5: the lock, consent and exclusions.

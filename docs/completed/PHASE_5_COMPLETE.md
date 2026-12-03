# Phase 5 complete: The lock, consent and exclusions

Shipped 2026-12-03. Goal: the feature that justifies one system instead of two.

## What shipped

**The lock.** One loader, `lib/guard/standing.ts`, works out where every player stands and
`promotable()` gives yes, or no with reasons from the fixed list. Every screen and every list
asks it. There are three kinds of lock:

- **Protect lock** (`locks`, kind `protect`). Made by the weekly run when a player reaches
  Concern or Act now. It is a row of its own, so it outlasts the flags: a player who went quiet
  after harm stays locked until a protection officer releases it. Scoring a week again carries
  an open lock forward and never makes a new one for harm an earlier lock already covered.
- **Self-exclusion and break.** Read from the players file. Londa cannot start, change or end
  one, and the player page says so.
- **Under review.** A recorded act. A protection officer places it with a required note and ends
  it with another. Both are written to the audit log. Nothing else creates or ends this lock.

**Release.** A protection officer, a required note, and only once the player has been clear of
Concern for 30 days of data (the newest run's data date minus the last data date at Concern).
Before that the player page says the day the data must reach. The server decides, not the
button. The release and its note go to the audit log and stay on the player page.

**The lock moment.** On the player page the line "Open to promotions" is struck through left
to right in 240ms and the lock tag presses in. It plays once, only when the lock lands while
the user is on the page. A player already locked shows the final state. Reduced motion shows
the final state at once.

**Consent (`/consent`).** "X of Y players have opted in", the ledger with search and a state
filter, the channel, the opt-in date, and the import each state was first seen in.

**Exclusions (`/exclusions`).** Self-exclusions with requested, applied, until, state and the
import first seen in. One applied after the day it was requested is marked with the number of
days. Breaks. Reviews with their notes. Protect locks with whether each can be released. The
file does not say who applied an exclusion, and the screen does not either.

**History from snapshots.** Each players import is compared with what was held before it. Each
change (opted in, opted out, exclusion started, changed or ended, break started or ended) is
written to `standing_events` with the import it was first seen in.

**Promo lists (`/lists`, `/lists/new`, `/lists/[id]`).** The builder has three parts: filters
(who, product, Keep level), the held-back panel, and the list. The held-back panel is always
there and has no control that closes it. It counts every refusal by reason and can name each
player and why, locked players first. A saved list keeps its filter sentence, its counts and
its codes. The list is built again on the server when saved: codes never come from the browser.

**Export.** A CSV of player codes and nothing else. The file name carries the day the data runs
to. Every code is decided again at the moment of export, so a player locked since the list was
saved is left out, and the screen says how many. Refused when the data is more than 15 days
old. Each save and each export is audited.

**Every door (`lib/guard/doors.ts`).** The list of every place a set of players can leave for
contact: the Keep rows that offer Mark contacted, the server action that records a contact,
the list builder for every combination of filters, and the export of every saved list.

## Proof

- `npm test`: 120 unit tests pass. New: release eligibility, the filter sentence, and the
  door registry checks (the exact list of door ids, every file a door names exists, no file
  calls the lock rule without being named by a door or on a short reviewed list, no route
  sends a CSV without being a door).
- `npx playwright test` on the production build: 65 pass. `tests/e2e/lock.spec.ts` (12 tests)
  on a 300 player set imported through the real pipeline:
  1. The run locks the planted Concern player, and the quiet-after-harm player is still locked
     four weeks after the flags stopped.
  2. Review: refused without a note, placed with one, the lock moment plays, the player leaves
     Keep, appears on the Desk and Exclusions, and is held back in the builder by name and
     reason. An operator admin cannot end it. The officer ends it with a note. Both audited.
  3. Release: refused at 28 clear days on screen and by the server, refused without a note,
     allowed at 35 days, audited with the note, and the lock does not come back when the weeks
     are scored again.
  4. A self-exclusion and a break offer no release.
  5. Consent figures match the database, search and the state filter work, the import is named.
  6. The late exclusion is marked "Applied 1 day after it was requested".
  7. A list is built, saved and exported: the file name is
     `londa-week-49-win-back-data-to-2026-11-29.csv`, the content is a header and codes only,
     and the save and the export are in the audit log.
  8. A player locked after the save is left out of the next export. With the data aged 20
     days the export is refused on screen and with a 409 from the address.
  9. Roles: a retention lead builds lists but cannot touch a lock or read exclusions. A
     protection officer cannot open or export a list (403). A viewer reaches none of it.
  10. No sideways scroll at 1280, 820 and 360px on the six new or changed screens.
  11. A second players file with five changed players writes exactly five change events, and
      the screens show them with the new import's name.
  12. Every door: who must not come out is worked out in plain SQL (no opt-in, self-excluded,
      on a break, under review, Protect lock, at Concern). Every door lets somebody out, and
      nobody forbidden or unknown comes out of any of them.
- Screenshots: `screenshots/phase-5/`, 14 of them.

## Found and fixed on the way

- Saving a list was not audited. It is now (`list.saved`).
- The held-back names were in code order, so on a big list the first 120 shown were all
  "no marketing consent". Locked players now come first.
- Two test assertions passed on content that was still hidden while the page streamed in.
  The tests now wait for the panel to be visible.

## Choices made here

- **Release is measured in data, not in calendar days.** 30 days clear means the newest
  scored data is 30 days past the last data at Concern. Days with no import do not count.
- **A released lock is not re-made for the same harm.** New harm after a release locks again.
  Harm that old data newly shows, dated after the lock's last harm, also locks again. That is
  the safe direction.
- **No marketing consent is not a lock.** The player stays on Keep, marked, and cannot be
  marked contacted or put on a list.
- **The export stamp is the file name**, so the file body stays codes only.
- **Protect locks are listed on `/exclusions`**, so an officer can find who can be released.
- **A released player stays off Keep** for the quiet-after-harm period. Release opens them to
  promotion lists, not to win-back.

## What could not be proven

- **A release with no hand in it.** The sample has no lock old enough to release (the oldest
  is 28 days clear). The test moves that lock's last harm date back a week by SQL to reach
  the other side of the rule, and puts the true date back before scoring again.
- **A lock at Act now.** The sample has no Act now player, so the Act now wording of the lock
  has not been seen on screen.
- **The motion itself.** The test proves the lock moment plays only for a lock that lands on
  screen. Nobody has watched the 240ms line. It needs a human eye.
- **The comparison group.** `promotable()` has the reason and the panel would count it, but
  nothing puts a player in the group until Phase 6.
- **The door test cannot see a door nobody wrote down by a path it does not scan.** It scans
  for calls to the lock rule and for routes that send CSV. A future door that queries players
  directly and sends them some other way would need a person to add it.
- **No operator has seen any of this.** The 30 days, the 15 days and the filter choices are
  defaults from the roadmap, not from a conversation.

## Next

Phase 6: results you can believe. The comparison group, and whether contact kept players.

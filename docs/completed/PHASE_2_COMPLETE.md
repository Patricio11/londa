# Phase 2 complete: The player model

Shipped 2026-12-03. Goal: raw rows become the per-player facts the rules need.

## What shipped

**The model (`lib/model/rebuild.ts`, migration `0002_model.sql`)**

Everything here is rebuilt from the raw rows and can be thrown away and built again. Days are
South African days. All of it runs as arithmetic in the database, in one transaction.

- `player_days`: one player, one day. Deposits (count, total, failed, by method), bets (count,
  stake, payout, by product, by hour band, by market group), withdrawals (requested, paid,
  cancelled by the player, money returned), bonuses, limit changes, deposit limit raises, the
  day's net effect on the balance, and the running balance estimate.
- **The balance is an estimate.** It is taken as zero before the first row seen. Money in:
  successful deposits, payouts on the day a bet settles, bonuses, and withdrawals that were
  cancelled or rejected. Money out: stakes, and withdrawals from the moment they are asked for.
  The column is named `balance_est_cents` everywhere.
- `market_days`: the market calendar. For each market group and day, how many players bet on
  it. A day counts as a round or draw when at least 5 players did
  (`MARKET_DAY_MIN_PLAYERS`). No fixture list is imported.
- `player_baselines`: the player's own normal, measured over six weeks that leave out the 14
  days before the newest day of data. Usual gap between betting days (the median), median
  stake, average successful deposit, deposit counts and days, products, hours, and for each
  market group the days the player bet on it against the days it ran.
- `player_facts`: one summary row per player for the Players table (first and last active day,
  last bet, last deposit, products, latest balance estimate).
- **Only touched days are rebuilt.** The import writes a mark, in the same transaction as the
  rows, for each player day a new row landed on (`rollup_dirty`). A row that already existed
  and was changed marks the whole player, because the day it used to sit on is not known. The
  rebuild takes the marks, rebuilds those player days, and re-checks the balance of that
  player's later days. An import that changes nothing marks nothing.
- The rebuild runs after every commit from the screens. If it fails, the import stands, the
  marks stay, and the next rebuild picks them up. `npm run model:rebuild` runs it by hand
  (`-- --full` rebuilds every player day). `npm run sample:import` rebuilds once after the
  last file.

**The Players screen (`/players`)**

- A ledger line (players, with activity in the files, locked now) and the table: code,
  registered, last active, products, lock state. 50 to a page.
- Search by player code, from the top bar (press `/` to focus). Below 821px the bar has no
  room, so the screen carries its own search box. Search looks at codes only, because a code is
  all Londa holds about a player, and the screen says so when nothing is found.
- Sort on click (player, registered, last active), with the arrow on the sorted column.
- The lock tag: the one pill, bottle green with a padlock, with the reason on hover and on
  keyboard focus. Here it comes from the players file: a self-exclusion or a cooling-off break
  that is running now.
- If an import has landed that the figures do not include, the screen says so in words and an
  operator admin can bring them up to date from there.
- A viewer is refused by the server and has no search box.
- New components, all custom: `SearchField`, `LockTag`, `Pager`, `SortHeader`.

**The manifest** now carries the expected baseline for three planted players (the steady
regular, the rhythm break and the missed-usual player).

## Proof

Production build (`npm run build`, then `npm run start` on port 3210), clock fixed at Thu 3 Dec
2026 08:00 SAST.

- `npm run typecheck`, `npm run lint`: clean. `npm test`: 10 files, 75 tests pass.
- `npm run test:e2e`: 33 tests pass (18 from earlier phases, 7 for the model, 8 for the screen).

The model, on a 300 player set (`tests/e2e/model.spec.ts`):

1. An import marks the player days it touched and the rebuild clears them.
2. The rollups add up to the raw rows: every count and total, and each breakdown against its
   plain column.
3. The balance: every player's latest estimate equals money in less money out worked out a
   second way. The planted winner reads R 1 600 after the win, R 100 the day the R 1 500
   withdrawal is asked for, and the same the day it is paid.
4. The market calendar matches a direct count of the bets, and the daily draw has a round on
   more than 90 of the 98 days.
5. **A planted player's baseline matches the manifest**: gap 4 days, usual deposit R 100,
   median stake R 50, ten days on the evening draw; and six Saturdays on the PSL for the
   missed-usual player. The window is 5 Oct to 15 Nov, measured back from 29 Nov.
6. **Re-running changes nothing**: a fingerprint of all four tables is the same after an empty
   rebuild, after a full rebuild, and after importing the same file again.
7. One new deposit rebuilds exactly one player day. The same deposit moved to another day
   rebuilds that whole player, and the old day's row is gone.

The screen (`tests/e2e/players.spec.ts`): the empty state, the list and counts, search from the
top bar with `/`, the lock tag and its reason, sorting and paging with no dead buttons, the
out-of-date notice and its fix, the viewer refused, and no sideways scroll at 1280, 820 and 360
pixels. Screenshots go to `screenshots/phase-2/` (not in git).

**The full development set** (5 000 players, 26 weeks, 362 755 bets):

| Step | Time |
| --- | ---: |
| Import all six files | 55.7 s (bets 49.7 s) |
| Build the model from nothing | 12.7 s |
| Full rebuild over an existing model | 17.7 s |
| Rebuild with nothing waiting | 0.0 s |

The model holds 185 729 player days, 934 market days, 4 964 player summaries and 4 489
baselines. **Done when** asked for under a minute: it is 12.7 seconds.

## Found and fixed on the way

- The first version wrote every player day twice (once, then again with the balance) and took
  46 to 57 seconds. The balance is now worked out in the same pass.
- Marking touched days slowed the bets import from 39.0 s to 49.7 s. That is the price of
  knowing what to rebuild.

## Choices made here that Phase 13 should check

Like every threshold, these are starting points, not facts about bookmakers:

- The baseline window is six weeks (the span Appendix B compares against), ending 14 days
  before the newest day of data.
- A market day needs 5 players. The count is stored, so the number can change without a
  rebuild of the calendar.
- Hour bands: night 00 to 05, morning 05 to 12, afternoon 12 to 18, evening 18 to 24.
- "Last active" is the last day with a bet, a deposit attempt or a withdrawal request.

## What could not be proven

- Baselines are stored for one date only: the newest day of data. Scoring an earlier week
  (Phase 3) needs the baseline as of that week. The window arithmetic takes any date, but the
  weekly run will have to call it, and that is not built or tested.
- The estimate can go below zero on real data, because the opening balance is unknown. On the
  sample set it never does. Nothing on screen shows a balance yet.
- 36 of the 5 000 players have no activity in the files and so no summary row. They are listed
  with "Nothing in the files".
- A code that appears in the activity files but not in the players file is counted in a note
  under the table and not listed. The sample set has none, so that note has not been seen.
- The 20 000 player set was not imported or rebuilt.
- Player codes are plain text, not links: the player page is Phase 4.
- A rebuild that fails after a commit is only logged on the server. The Players screen shows
  the notice, but no other screen does.
- CI has still never run on a server: the repository has no remote.

## Next

Phase 3: the engine (signals, levels, reasons, the weekly run, the check against the manifest).

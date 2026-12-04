# Phase 10A complete: every game

Shipped 2026-12-04, before Phase 11, at the owner's request. Goal: Londa protects a player whatever
they play (sport, racing, numbers, virtuals, slots, live casino, table games, crash); each operator
chooses what it promotes, and a casino game only with the platform owner's grant while Legal
question 5 is open (10A.6); and an operator's own files import in whatever shape its platform
writes them (10A.7). The research behind it is in `docs/research/EVERY_GAME.md`.

## 1. What a player plays

- **Products named, not lumped** (`lib/engine/products.ts`): `sports`, `horse_racing`,
  `lucky_numbers`, `virtual_sports`, `slots`, `live_casino`, `table_games`, `crash_instant`,
  `other`, in the groups **betting** (sports, racing, virtuals), **numbers** and **casino**.
  Anything a file calls a product that Londa does not know is `other`. Old files still import.
- **Two new files**, through the same import as the rest (matching, validation, the personal-detail
  guard, one transaction, re-import adds nothing, audited):
  - `games.csv`, the game list: `game_id, game_name, product, provider`. It is imported before the
    bets and sessions, so a row that names a game is put under the right product.
  - `sessions.csv`, one row per player per game session: start, end, rounds, staked, won, bonus
    staked and largest stake. Hundreds of spins stay one row.
- **Sittings** (`lib/engine/sittings.ts`): sessions on any game joined when the break between them
  is under 15 minutes. Time is measured in sittings.
- **The player model** (`lib/model/rebuild.ts`) adds, per player per day: sessions, rounds, minutes
  played and minutes after midnight (overlapping sessions are counted once), with stake and result
  including sessions. Stake medians are kept per product. The market calendar and K6 read
  scheduled products only (sport, racing, numbers).

## 2. Signals for every game

| Signal | What it reads | Default |
|---|---|---|
| P9 Long sittings | sittings of 4 hours or more, 3 times in 7 days | on |
| P5 Night play | also counts time played after midnight (300 minutes) | on |
| P7 Stakes climbing | each product against its own median stake | on |
| P11 Chasing losses (serious) | a sitting losing R 500 or more, then another within 60 minutes at double the stake per round, 3 times in 14 days | on |
| P12 Fast play | 12 rounds a minute or more for 3 hours in 7 days | on |
| P13 Drift to casino | casino share of the stake from under 20% to over 60%, at least R 1 000 on casino | on |
| P14 Losses beyond usual | a week's loss 3 times the usual week, at least R 2 000, and beyond the worst week before | on |
| P15 Time climbing | weekly time up by half, three weeks running, from at least 5 hours | on |

Each has a switch and one threshold on the Rules screen, a reason line in the player's own
numbers, a mark on the trace, and a planted player. A stored rule set is upgraded once, as a new
version with the note "Londa added the every-game signals.", written to the audit log as Londa.
A signal that needs the sessions file is listed as not used when none has been imported.

## 3. The guard: the operator chooses what it promotes (10A.6)

- **Each operator holds its promoted products** (`orgs.promo_products`, read only through
  `lib/guard/promoted.ts`). Sports, horse racing and lucky numbers start on. An operator admin
  switches each on or off on **Settings, What {operator} promotes**; each switch is written to the
  audit log with who did it and the products before and after.
- **Casino products and virtual sports need a grant.** The operator admin asks from Settings with
  a note; the platform owner grants or declines on Requests (the card says Legal question 5 is
  still with the attorney); only then does a switch appear, and the operator switches it on. The
  platform owner can take a grant back on the operator's page in the console, which switches the
  product off at once. A product stored as on without a grant is read as off, however it got there.
- **One rule everywhere a product is checked:** the list builder offers only promoted products;
  asking for another by address or form is refused on screen, at save and at export, and each
  refusal is audited with the product; the plain-language filters are told which products may be
  asked for and refuse the rest; Keep contacts and the doors test read the same rule.
- **A player who plays nothing promoted is held back** from every promotional list, export and
  Keep contact (`not_promoted`, "Plays nothing promoted"), virtual-sports-only players included.
  It is not a lock: the row is marked on Keep and the held-back panel counts it.
- **No draft offers free spins**, whatever is switched on. `tests/unit/no-casino-promotion.test.ts`
  reads every template.
- **The evidence pack** says what the operator promoted when the pack was made, and whether a
  casino product was among them.

## 4. Screens

- **Player page, How they play:** each product with time, rounds, staked, result and share of the
  stake; the sittings of the seven days the week's flags read, with start, length, pace and
  result; the play clock (time at a game, and how much after midnight); and the cost of an hour.
  What they play, by game, counts sessions for casino games. The timeline has a **Play** view: the
  first time each product was played, and the weeks the stake moved to another kind of game.
- **Desk:** Protect counted by kind of game, each with a link to the filtered list, and how many on
  Keep play nothing the operator promotes.
- **Protect, Keep and Players** filter by the kind of game played.
- **Evidence pack:** a new page, section 6, "Every game the players play": Protect by kind of game,
  sittings of four hours or longer, and promotions withheld and refused for a product. The pack is
  now five pages. A pack made before this keeps its four pages and its numbering.
- **Imports:** "What each file switches on", one line per file, needed or optional.

## 5. Files in any shape (10A.7)

An operator's export is read as its platform writes it. Nothing has to be renamed or reformatted
before upload.

- **Columns matched by meaning and by their values** (`lib/import/map.ts`). A column name is read
  as words that mean the same ("Customer No", "client_ref" and "playerid" are all the player code;
  "Wagered", "Turnover" and "Stake" are the stake), and the first 20 000 rows are read for what each
  column holds (`lib/import/profile.ts`): times, amounts, yes or no, or a handful of repeated
  words. A column whose values cannot be the field is not offered for it. A saved match still wins.
- **Each column read in its own layout** (`lib/import/read.ts`): times as ISO, year first, day first
  (28/11/2026 or 28-Nov-2026), month first, epoch seconds or milliseconds, or Excel day numbers, a
  time with no offset taken in the operator's time zone; money in rand (R 1 500,00, 1,500.00,
  1.500,00, (25.00)) or cents; yes and no as Y, Yes, 1, true, Ja and their opposites.
- **The operator's own words** for products, methods, statuses, channels, limit kinds and purposes
  are matched to Londa's ("Video Slots", "Live Dealer", "Ozow", "Reversed by Player"). The Match step
  shows **How the values read**, with three of the file's own values read the chosen way, and
  **Your file's words**, each with what Londa matched it to. A word Londa does not know says "Not
  matched yet" and the admin chooses what it means, or to set its rows aside. A word found only
  later in the file sets its rows aside with the reason and is offered on going back to the columns.
- **Separators:** comma, semicolon, tab or pipe, found from the first line.
- **Remembered per operator and kind of file:** next week's file goes straight to the check when its
  columns are there and every word in it is known. A new word stops it at the Match step.
- **Privacy:** the profile keeps only shapes, and the words of a column whose values repeat (a
  product, a status); a column of names or notes keeps none. It is cleared when the file is
  committed or discarded.
- **Field names are plain:** "Amount", "Stake", "Payout" (no longer "Amount (cents)"); the unit is
  chosen under How the values read.
- `npm run sample:reshape` writes the sample the way another platform might export it (other
  names, semicolons, day-first local times, rand with a decimal comma, Y and N, its own words, and
  one word Londa does not know, "PayShap"), for trying the Match step by hand.

## 6. The sample bookmaker plays everything

The generator writes a game list of 15 invented games across every product and a sessions file.
New regulars play slots in the evening, mix sport and slots, or play live tables. Nine new planted
players (P-90022 to P-90030): a steady slots regular who is on no list, and one for each new or
changed signal, including a sports bettor drifting to a crash game. `docs/DEMO.md` has a casino
player's walk.

## 7. Proof

- **Engine against the manifest**, full sample (2 000 players, 16 weeks): 30 of 30 planted players
  on the right list at the right level, the steady slots regular on neither.
- **Players flagged who were not planted, Protect:** 9 in the last week. Six are P14 (high-stakes
  bettors in their worst week, by their own history), one P1, two P4. Keep is unchanged.
- **Tests (10A.1 to 10A.5):** unit (`tests/unit/every-game.test.ts`, `no-casino-promotion.test.ts`,
  `pack.test.ts` and the rest). Browser: `tests/e2e/games.spec.ts` (7 tests) and the full suite.
- **10A.6:** `tests/e2e/promotion.spec.ts`: horse racing switched off and a list for it refused and
  audited; slots cannot be switched on without a grant, even by calling the store directly; asked,
  granted on Requests, switched on, and a slots list built; every step in the audit log with who
  did it, in order. `accounts.spec.ts`: a signed-in platform owner takes the grant back on the
  operator's page and the product is off at once. Unit: `no-casino-promotion.test.ts`.
- **10A.7:** `tests/unit/any-shape.test.ts` (20 tests): every layout, unit and word list; for every
  one of the nine sample files reshaped, every column found by meaning and every row reads to the
  same values as the standard file. `tests/e2e/any-shape.spec.ts`: the 300 player sample imported
  as Londa writes it, the database reset, and the reshaped files imported (the deposits through
  the Match step, answering PayShap): **every row of every table, the player model, the weeks
  scored, the flags and the locks are identical** (an md5 of each table). Next week's file goes
  straight to the check; a new word sets its row aside and comes back to be answered.
- **Suites, 2026-12-04, production build:** unit 242 of 242; browser 142 of 142 (27 minutes).
  Fourteen older browser expectations were brought up to date on the way (nine files not seven, a
  five-page pack, game sessions in the daily totals and the balance, and the promotion rule in the
  tests' own plain SQL); in none of them was the app wrong. One real fault was found and fixed:
  saving a promotion switch or grant failed on the database write.
- **Screenshots** in `screenshots/phase-10a/`: the casino player's page, the refused casino list,
  the Desk, Players and Imports at 360px and in the dark theme, the pack's every-game page, the
  Match step on another platform's file (12, 14 at 360px, 15 dark), a check with an unknown word
  (13), the promotion settings (16, 17 at 360px, 18 dark) and the platform owner's grants (19).

## 8. Choices made on the way (reversible)

1. A player who plays nothing the operator promotes is held back from promotion (section 3). By
   default that is anyone who plays only casino games or virtual sports.
2. The play panel's seven days end where the week's flags end (the Sunday before the week), not
   today, so the sittings it lists are the ones the flag counted.
3. The play clock counts time at a game. A 10 minute break inside a sitting is part of the
   sitting's length but not of the clock.
4. The pack counts sittings of four hours or longer, fixed, whatever P9's threshold is that week.
5. Granting a product does not switch it on: the operator does, so the choice stays the operator's.
6. A time with no offset is read in the operator's time zone, and day first when the values cannot
   tell (South African exports write the day first); the Match step says so when it is unsure.
7. Whole numbers with no unit in the column name are read as rand when a typical value is under
   1 000, else cents, and the Match step says it was unsure.

## 9. Not proven

- **No real operator file has been read.** The reading has been proven on the sample written two
  ways, not on a real SA platform's export; the pilot (Phase 13) must check it. The word lists
  (Ozow, 1Voucher, Aviator and the rest) are a start and will grow from real files.
- **Not built (10A.7):** Excel workbooks (.xlsx) read directly, and asking the assistant about a
  column Londa cannot place. Both are on the ROADMAP as "Not yet".
- **P14's false alarms** are high-stakes bettors in their worst week. Six in 2 000 is acceptable on
  sample data. It must be measured on real data before the pilot relies on it (Phase 13).
- **The thresholds of P11, P12, P13 and P15** come from the research, not from SA players.
- **Legal question 5** (may casino play be scored, and ever promoted) is unanswered. Until it is,
  casino games and virtual sports are promoted only where the platform owner grants it, and the
  grant screen says the question is open.
- **Load:** a sessions file ten times the sample's size has not been imported. Phase 11.

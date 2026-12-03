# Phase 3 complete: The engine

Shipped 2026-12-03. Goal: signals, levels and reasons, all pure, all tested, all versioned.

## What shipped

**The engine (`lib/engine/`), pure: no database, no network, no clock (lint enforces it)**

- `signals.ts`: each signal of Appendix B is one function. Facts, the player's baseline,
  thresholds and the run's context go in. Nothing, or `{ signalId, values, observedOn }`, comes
  out. K1 to K7 and P1 to P8 are on. P9 and P10 exist, are off, and never fire.
- `rules.ts`: the rule set, a versioned document of which signals are on and their thresholds.
  The defaults ship in code. The copy a run used is stored in `rule_sets`.
- `levels.ts`: Keep is Likely with one signal and Very likely with two or more. Protect is
  Watch with one, Concern with two or more or any one marked serious, Act now with three or
  more including one serious.
- `reasons.ts`: one sentence per flag, written from the stored values, with real numbers and
  dates. K4 and P3 say the balance is estimated.
- `score.ts`: one player, one week, and **quiet after harm**. A player who is locked by the
  operator's record, or was on Protect at Concern or Act now in any week of the last 90 days,
  or is this very week, raises no Keep signal. The signal that would have fired is stored as
  silenced, so the run can count them.

**The weekly run (`lib/run/`, migration `0003_engine.sql`)**

- A week's lists are built from the data up to the Sunday before it. The run for Week 49
  (30 Nov to 6 Dec) reads the data to Sun 29 Nov.
- `runWeek` scores every active player (anything in the last 56 days) and stores `runs`,
  `run_players` (the levels) and `flags` (signal, values, the day it was seen, silenced or
  not), with the rule set version. Running a week again replaces what was stored for it.
- A past week sees only what was known then: a bet that settled later is unsettled, a
  withdrawal completed later is still pending, and the baseline is measured back from that
  week's own Sunday.
- `runRecentWeeks` scores the newest week and the 13 behind it, oldest first, so each week can
  see harm recorded in the weeks before. It runs after every import, after the model rebuild.
- The run records the signals it skipped and why: P9 (needs session data), P10 (needs legal
  review), and P8 when no limits file has been imported.
- `npm run engine:run` scores by hand. With `-- --manifest sample-data/manifest.json` it checks
  the newest run against the manifest.

**The manifest** now also lists the generated players whose activity the generator really
ended, so a Keep flag can be told apart as a true catch or a false alarm.

## Proof

Production build, clock fixed at Thu 3 Dec 2026 08:00 SAST.

- `npm run typecheck`, `npm run lint`: clean.
- `npm test`: 11 files, 103 tests pass. The 28 new ones in `tests/unit/engine.test.ts` cover
  every signal (it fires, it stays silent on the steady regular, and it behaves at the edge of
  each threshold), the levels, quiet after harm, and the wording of the reasons.
- `npm run test:e2e`: 41 tests pass. The 8 new ones in `tests/e2e/engine.spec.ts`, on a 300
  player set imported through the real pipeline:
  1. 14 weeks are scored, oldest first, with rule set version 1 stored.
  2. **Every planted player lands on the right list at the right level** (21 of 21), and every
     signal that is on fired for a planted player.
  3. **The steady regular is on neither list**, in any week.
  4. **Every flag carries a readable reason and a rule version.** All 15 planted reasons are
     checked word for word, for example: "Cancelled 2 withdrawals in the last 14 days, on Fri
     20 Nov and Thu 26 Nov."
  5. Quiet after harm on the planted player: at Concern in Weeks 44 and 45, silent on Keep in
     every week after, with the silenced signal stored and counted. The self-excluded planted
     player is silenced the same way.
  6. P9 and P10 are recorded as skipped, with why, and have no flags.
  7. A past week sees only what was known then.
  8. Scoring the same weeks again stores exactly the same thing.

**The full development set** (5 000 players, 26 weeks):

- All 21 planted players correct.
- 14 weeks scored in 18.8 seconds (27.2 the first time, when each week's baselines are written).
- Week 49: 4 626 players scored. 11 on Protect, 5 of them locked at Concern.

**The false alarm estimate.** In Week 49 the run put 261 players nobody planted on Keep, and 3
on Protect (P4 twice, P7 once).

| | Players |
| --- | ---: |
| On Keep, not planted | 261 |
| of which the generator had really stopped | 57 |
| of which still active: false alarms | 204 |

False alarms by signal: K6 94, K1 73, K7 25, K5 12. That is 4.4% of the players scored. Quiet
after harm silenced 10 players nobody planted.

Read this number for what it is. The generated players decide each day by a coin toss, with
no memory, which is the hardest case for any rule about habit. Real players are probably more
regular, and the number says nothing certain about a real book. It does say the Keep list is
too long to work by hand on this data, and that K6 and K1 are where to look first.

## Choices made here that Phase 13 should check

Appendix B gives the thresholds. These guards were added so the signals behave, and each is a
value in the rule set:

- **K1** needs at least 6 betting days in the six weeks (a rhythm to break), and the silence
  must be longer than the longest gap in those six weeks. Without these two, K1 alone flagged
  496 players.
- **K6**: "usual" is the same market group on the same weekday on at least 5 of the 6 weeks.
  "Missed twice" means both of that weekday's days in the last 14 were days the market ran
  and the player bet on neither.
- **K2** needs 2 deposits in the 14 days and 4 in the baseline. **P7** needs 10 bets in each.
- **K4**: the win must have settled within 48 hours before the withdrawal was asked for.
- **P1** needs at least R 100 in the first of the four weeks. **P3** takes "near zero" as
  R 10 or less. **P2** holds a player with no baseline to one deposit a day.
- **No Keep signal for a closed or suspended account.** Nobody is asked to win one back.
- A player is scored only when the last 56 days hold anything for them.

Two planted scripts were corrected, because a second signal truly fired on them: the bonus
player now plays on their usual day (K6 no longer fires beside K5), and the withdrawal-reversed
player's usual stake is R 200 (P7 no longer fires beside P4).

## What could not be proven

- **Locks are not built.** The run stores levels. The lock that persists until a protection
  officer releases it is Phase 5. So the planted quiet-after-harm player is checked as silent
  on Keep, but "refused because of a Protect lock" is not checked yet.
- **Lock history is a snapshot.** A past week uses today's players file to decide who was
  self-excluded or on a break. The history arrives in Phase 5.
- How many truly stopped players the run missed was not measured, only how many it caught.
- Nothing on screen shows a flag yet. The Desk and the lists are Phase 4.
- The rule set cannot be edited. A second version has never been stored (Phase 8).
- After an import from the screens, a commit waits for the model and 14 weeks to be scored:
  about 6 seconds for a small file on the 300 player set, and longer on the full set. It is
  not done in the background.
- The 20 000 player set was not scored.
- CI has still never run on a server: the repository has no remote.

## Next

Phase 4: the Desk, the two lists and the player page.

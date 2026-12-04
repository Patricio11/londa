# Part A complete: the whole product, on a sample bookmaker

Phases 0 to 9, built 2026-12-03 to 2026-12-04. Part A was to build every screen, working, on
generated data, with the real engine doing the real work. It has one demo operator and a role
switcher instead of sign-in. No real player is in it, and none may be until the Legal gate is
passed.

## What a stranger can do with it

`docs/DEMO.md`, in seven minutes:

1. Open the landing page and the demo.
2. Read the Desk: Keep and Protect side by side, the locked, the overdue.
3. Open a player at risk of harm, read why in sentences, and record what was done.
4. Record a contact on Keep, and build a promotional list that holds back everyone it must.
5. See which of the sending tool's messages reached a player who was held back.
6. Generate the month's evidence pack and sign it.
7. Find every step in an audit log that nobody can change.

## What was built

| Phase | What | Write-up |
|---|---|---|
| 0 | The shell, both themes, the clock, roles, the promo guard, the audit log | `PHASE_0_COMPLETE.md` |
| 1 | The sample bookmaker (21 planted players) and the streaming import with the personal-detail guard | `PHASE_1_COMPLETE.md` |
| 2 | The player model: daily rollups, balance, market calendar, baselines | `PHASE_2_COMPLETE.md` |
| 3 | The engine: fifteen signals, levels, reason lines, versioned rules, quiet after harm | `PHASE_3_COMPLETE.md` |
| 4 | The Desk, Keep, Protect and the player page | `PHASE_4_COMPLETE.md` |
| 5 | The lock, consent, exclusions, promo lists, the test of every door | `PHASE_5_COMPLETE.md` |
| 6 | Results against a comparison group | `PHASE_6_COMPLETE.md` |
| 7 | The evidence pack and the audit screen | `PHASE_7_COMPLETE.md` |
| 8 | Rules, message drafts, plain-language filters | `PHASE_8_COMPLETE.md` |
| between | Every action audited; a sealed log, frozen weeks, the timeline; the platform owner, deadlines, results in rand, charts, games, downloads | `AUDIT_COMPLETE.md`, `TRUST_COMPLETE.md`, `PLATFORM_AND_INSIGHTS_COMPLETE.md` |
| 9 | States, small screens, print, keyboard, accessibility, the sent-campaign check, the landing page, the demo | `PHASE_9_COMPLETE.md` |

## How well the engine catches, on generated data

From Phase 3, on the full development set (5 000 players, 26 weeks of data, Week 49):

- **All 21 planted players** are flagged, or left alone, exactly as their scripts say.
- 4 626 players scored. 11 on Protect, 5 of them locked at Concern.
- **False alarms on Keep:** the run put 261 players nobody planted on Keep. The generator had
  really stopped 57 of them, so those are true catches. **204 were still active: false alarms.**
  That is **4.4%** of the players scored.

| | Players |
| --- | ---: |
| On Keep, not planted | 261 |
| of which the generator had really stopped | 57 |
| of which still active: false alarms | 204 |

- False alarms by signal: K6 (a usual league or draw missed twice) 94, K1 (rhythm break) 73,
  K7 (new player stalled) 25, K5 (bonus then gone) 12.
- On Protect, 3 players nobody planted were flagged (P4 twice, P7 once).
- Quiet after harm silenced 10 players nobody planted.

**Read these for what they are.** Each generated player decides each day by a coin toss, with no
memory. That is the hardest case for any rule about habit. Real players are probably more
regular, and these numbers say nothing certain about a real book. They do say the Keep list is
too long to work by hand on this data, and that K6 and K1 are the first to tune. The Rules screen
(Phase 8) lets an operator do that with a preview, and Phase 13 measures it on real data.

## What holds it together

- **One rule for promotion** (`promotable()`), asked at every door that could reach a player:
  the Keep list, Mark contacted, a promo list, its export, a message draft. A test tries every
  door.
- **The audit log** records every action and every refusal, with who did it. It is sealed entry
  to entry by the database, and nobody can change it, the platform owner included.
- **Frozen weeks and signed packs** never change. Changing one is a request to the platform owner,
  with a note, audited.
- **One clock** and South African weeks, working days and public holidays.

## Proof at the gate

On the production build, on 2026-12-04:

- 184 unit tests and 113 browser tests pass, and lint is clean.
- Every route opens for every role at 1280px, 820px and 360px in both themes, with no sideways
  scroll, no error, and no WCAG 2.2 AA violation the automated sweep can find.
- The demo script was followed by `tests/e2e/demo.spec.ts` on a laptop and a phone, in both
  themes, to a signed pack, four times without a dead end.

## What Part A does not prove

- **That it works on real players.** Every figure above comes from generated data. Phase 13 is the
  pilot.
- **That a stranger can follow it unaided.** A machine followed the demo on a laptop and a phone,
  in both themes. A person has not yet. That person is the last box of the gate.
- **That an operator wants it, and at what price.** The Validation track has held 0 of 5
  conversations (`ROADMAP.md`).
- **That it may be used.** The four legal questions are unanswered (`ROADMAP.md`, the Legal gate).

## Next

The Legal gate and the Validation track, then Part B: accounts (Phase 10), isolation and scale
(Phase 11), security and data handling (Phase 12), then the pilot on real data (Phase 13).

# Phase 8 complete: Rules screen, message drafts, plain-language filters

Shipped 2026-12-04. Goal: the three things that make it pleasant, built last because none of
them proves the core.

## What shipped

### 8.1 Rules (`/rules`)

Every signal with its name, its definition written from the rule set, whether it is on, and how
many players it flagged in the newest week. Each signal has a switch and one threshold that can
be moved with a stepper inside a permitted range (`lib/rules/spec.ts`). The range is printed
under the control. Long sessions and Payday concentration are off, say why, and have no switch.

A change is a draft until it is previewed. The preview scores the newest week again under the
changed rules in a read-only transaction and writes nothing (`lib/rules/preview.ts`, which calls
the same `scoreWeek` the weekly run now uses). It shows Keep, Protect and the locked players:
now, with the change, how many would join and how many would leave, and each signal whose count
moves. Changing the draft takes the preview away, so what is saved is what was previewed.

Saving needs a note, stores the next version (`rule_sets`), never edits an old one, and is
audited as `rules.changed` with the note and the changes in words. If someone else saved in the
meantime the save is refused. The next import scores with the new version. The screen says
which version the rules are at and which version the newest week was built with.

### 8.2 Message drafts

Londa sends nothing. On a player's page a panel offers text to copy:

- **Keep.** One English draft for each Keep reason the player has, with its tokens filled from
  that reason's own values. Every draft ends with how to opt out, the age line and the helpline.
  A draft with a token the records cannot fill is refused, never handed over half filled.
- **A draft is a door.** `messages.draft` is on the every-door list. It asks the same rule as
  Mark contacted, so a locked player, one with no consent, and one in the comparison group have
  no draft.
- **Other languages** (isiZulu, isiXhosa, Afrikaans, Sesotho) are empty slots marked "Awaiting
  review by a first-language speaker". They hold no wording, so they cannot be used.
- **Protect.** No draft exists for any Protect reason. The one message is the safer-gambling
  message: fixed wording, no offer, no opt-out line, and the National Responsible Gambling
  Programme helpline, 0800 006 008. It is offered to those who do Protect work.

The helpline number was checked on 2026-12-04 against the National Gambling Board's page
(ngb.org.za) and the Western Cape Government's responsible gambling page (westerncape.gov.za).
Both give 0800 006 008, toll-free, day and night.

`/rules?tab=messages` lists every template with its tokens open, and the language slots.

### 8.3 Plain-language filters (off by default)

`lib/ai/filters.ts` turns a question into the list builder's own three filters. The model is
given the builder's fixed choices and the question. The file reads no database: it cannot be
given a row. What comes back is checked against a schema and then read again by the builder's
own parser, so only its fixed choices survive.

In the builder the reading is shown as the filter sentence with its three choices open to
change. Nothing is built until "Use these filters". If part of the question is something the
filters cannot say, the screen says so. If the assistant fails, the builder says so and works
by hand as before.

It is off unless the environment has `ANTHROPIC_API_KEY` and an operator admin has switched it
on at `/rules?tab=assistant` (audited as `settings.changed`). The server asks both again on
every question.

### New controls

`components/ui/Switch.tsx` and `components/ui/Stepper.tsx`, both Londa's own and keyboard
operable. The stepper takes the arrow keys, Home and End.

## Proof

- `npm test`: 161 unit tests pass. New in `tests/unit/rules.test.ts`: every default sits in its
  range, values outside the range or off the step are refused, only a protection officer changes
  a Protect signal, a fixed-off signal cannot be switched on, the drafts fill their tokens, an
  unreviewed language has no wording, the safer-gambling message is fixed and carries the
  helpline, the adapter's instructions hold only the builder's choices, and with no key it is off.
- `npx playwright test` on the production build: 84 pass. `tests/e2e/rules.spec.ts` (6 tests) on
  the 300 player set:
  1. A retention lead and a viewer are refused. An admin sees every signal with its count from
     the stored run, may move a Keep signal, and finds the Protect controls disabled.
  2. The stepper stops at both ends of the range. A preview's "now" figures equal the stored
     lists, and after it the lists and the rule sets are unchanged. Editing after a preview
     removes it. Saving needs a note, makes version 2, leaves version 1 as it was, and is
     audited. Then the weeks are scored again: week 49 carries version 2 and lands exactly on
     the preview's figures, every Rhythm break flag clears the new bar, and the signal switched
     off raised nothing.
  3. A Keep player found in plain SQL to be contactable has a draft with the days filled from
     their own flag, the opt-out and the helpline, and no open brace. The clipboard holds
     exactly that text. The four other languages are marked unusable. A player with no consent,
     a self-excluded player and a player on both lists have no draft panel. The protection
     officer gets the fixed safer-gambling message and no Keep draft.
  4. With the setting off the builder has no box. A protection officer cannot move the switch.
     An admin switches it on, audited. A question is read into a sentence while the address and
     the list stay as they were. The reading is changed, then used, and the builder shows it.
     A question about spend is flagged as not something the filters can say. A failing
     assistant gives a plain error.
  5. A question from a page left open after the setting is switched off is refused by the server.
  6. No sideways scroll at 1280, 820 and 360px, with the preview open on a phone.
- The every-door test in `tests/e2e/lock.spec.ts` now walks five doors, the draft among them.
- **On the full sample (5,000 players)**, viewed on the production build: a preview takes about
  1.4 seconds. Raising Rhythm break from 2 to 2.5 times and switching Night play off would take
  Keep from 270 to 253 players and Protect from 11 to 10.
- Viewed in light and dark: `screenshots/phase-8/`.

## Choices made here, confirmed by the owner on 2026-12-04

These are business facts chosen so the phase could be built. The owner agreed to them on
2026-12-04. The question left open here, whether past weeks should keep the rules they were
first scored with, is answered by frozen weeks (`docs/completed/TRUST_COMPLETE.md`).

- **The permitted ranges** in `lib/rules/spec.ts`, and that each signal has one movable
  threshold. The other numbers are tied to how much history the weekly run reads.
- **Only a protection officer changes a Protect signal.** An operator admin changes Keep
  signals only. The roadmap gives both roles "rules.change" and does not split it.
- **Quiet after harm (90 days) cannot be changed** on this screen.
- **The wording of every draft**, including "Reply STOP to opt out" and the age line. Written
  for the sample operator. Not reviewed by a lawyer or a compliance officer.
- **The four language slots**: isiZulu, isiXhosa, Afrikaans, Sesotho.
- **The assistant's switch lives on the Rules screen** until Settings is built in Phase 9.
- **The model** is `claude-opus-5-5` at low effort, through Anthropic's SDK. Since 2026-12-04
  OpenAI is used when `OPENAI_API_KEY` is set (`PLATFORM_AND_INSIGHTS_COMPLETE.md`, section 7).

## What could not be proven

- **The real assistant.** No key is in this environment, so no question has been sent to a
  model. The browser tests run a stand-in (`LONDA_AI_FAKE=1`) that answers in the same schema.
  Everything around the model is proven. How well a real model reads real questions is not.
- **A rule change applies to every week the next import scores**, not only new weeks. An import
  scores the newest week and the 13 before it again, all with the newest version. The signed
  evidence pack is not affected, but a draft pack and the Results tab for those weeks will
  move. Whether past weeks should keep the rules they were first scored with is open.
- **The preview is of the newest week only.** It says nothing of earlier weeks.
- **Two people saving at once** is refused in code (the version check) and not shown in a test.
- **The server's refusal of an admin changing a Protect signal** is proven in the unit test of
  the rule, and by the disabled controls. No forged request was sent.
- **That the drafts are good messages.** No operator has read them and none has been sent.
- **Naming a reviewer for a language** has no screen. A language becomes usable by adding its
  wording and reviewer in `lib/messages/templates.ts`.
- **The helpline's hours and number can change.** It was checked on the day and is in one place.

## Next

Phase 9: states, small screens, print, the demo gate.

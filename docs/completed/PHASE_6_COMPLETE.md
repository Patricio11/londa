# Phase 6 complete: Results you can believe

Shipped 2026-12-03. Goal: show whether contacting players kept them, without fooling anyone.

## What shipped

**The comparison group (`lib/guard/comparison.ts`).** Each week 10% of the Keep players who
may be promoted to are drawn into it. The draw is the first 32 bits of
md5("player code:week id") modulo 100, under 10. Nothing is stored and nobody chooses. The
standing loader sets it only for a Keep player with no other refusal, so a locked or
unconsented player is never in the group. `promotable()` refuses the group with the reason
`comparison_group`, so every door that already asks the lock rule keeps them in.

**On screen.** On Keep and on the Desk the group's rows are greyed, say "Comparison group",
and have no contact button. A line above the list says how many there are and why. The player
page says the same. The server refuses a contact for them with its own sentence. The list
builder holds them back under "In this week's comparison group". The Desk's "open to contact"
figure leaves them out.

**The outcome.** A player bet again when the files show a bet in the 14 days from the week's
Monday. A week is complete when the data reaches the last of those days. Until then its row
says the day the answer will be known, and it is left out of every pooled figure.

**Keep results (`/keep?tab=results`).** Everyone open to contact against the comparison group.
Contacted is a count inside the first group, never a group of its own.

- The pooled window: the last 4, 8 or 12 complete weeks added together (8 by default), as one
  sentence of counts, and a percentage for each group.
- Each week on its own, newest first.
- A group under 20 players gets "too few to say" where the percentage would be.
- No "effect", no difference, no arrow. A note says a gap can be chance.

**Protect results (`/protect?tab=results`).** Players on Protect by level, how many were acted
on, how many actions, the median and longest time from Monday to the first action, and
actions by kind. No percentage and no comparison group.

**The Desk's last-week line** reads from the same function as the Results tab. For a complete
week it is the result sentence. For a week still inside its 14 days it gives the counts and
the day the outcome will be known. It links to the results.

## Proof

- `npm test`: 128 unit tests pass. New: the draw is stable, changes by week and takes about
  10% of 20,000 codes. The lock rule refuses the group. Percentages start at 20 players.
  Pooling adds counts and never averages percentages. The result sentence, the median, and
  time in words.
- `npx playwright test` on the production build: 71 pass. `tests/e2e/results.spec.ts` (6 tests)
  on a 700 player set, sized so this week's group is not empty. Every figure on screen is
  compared with a count worked out in the test by plain SQL, where Postgres computes the draw
  itself with its own md5:
  1. The greyed rows on Keep are exactly the players SQL says are in the group. No contact
     button, the player page says so, and the server refuses the contact.
  2. Nobody in the group comes out of any of the four doors. Everyone in the group is refused
     for that one reason only, so no locked player is in it. The builder holds them back by
     name.
  3. The Results tab has 14 weeks, 12 complete. Every complete week's counts for both groups
     match SQL. The pooled sentence and both rates match for 8 weeks and for 12. A small group
     says "too few to say". The words "held back" do not appear on the tab.
  4. A contact shows as a count in the first group. The Desk's last-week line matches.
  5. Protect: one action recorded on Thursday 08:00 gives "1 of N" acted on and
     "3 days 8 hours". The tab holds no percent sign and no word like "effect".
  6. A viewer is refused. No sideways scroll at 1280, 820 and 360px.
- **On the full sample (5,000 players)**, viewed on the production build: 12 complete weeks
  with both groups. Pooled over 8 weeks, 630 of 843 open to contact bet again (74.7%), and 77
  of 102 in the comparison group did (75.5%). Every single week's comparison group is under
  20 and says "too few to say". Week 48: 112 open to contact, 14 in the group.
  Screenshots: `screenshots/phase-6/`.

The two rates on the sample are about equal, and that is the right answer: nobody in the
sample was contacted, so there is nothing for contact to have changed.

## Choices made here

- **The group is worked out when asked, not stored.** The hash is fixed, but who is
  "promotable" is read from the records as they stand. A player who opts out next month
  leaves the groups of past weeks too. Storing each week's groups would freeze them. This is
  the main thing to revisit: see below.
- **Day one is the week's Monday**, the day the list is for. Not the day of contact, which
  the comparison group does not have.
- **The minimum group is 20** for a percentage. Counts are always shown.
- **The share (10%), the minimum (20) and the 14 days are constants in code.** Settings is
  Phase 9.
- **Protect time to first action runs from Monday 00:00**, not from the import, so weeks can
  be compared with each other.

## What could not be proven

- **That contact works.** The sample has no contacts and no built-in response to an offer.
  The screen can only show two equal groups. A real answer needs a real operator.
- **Past weeks shift when the players file changes.** Consent and exclusions are read from
  the newest file for every week, because the file is a snapshot. A week's groups can change
  after the fact. The counts are honest for the records held, but a figure quoted last month
  may not be reproduced exactly. Freezing each week's groups at the time is the fix.
- **Changing the share later would redraw past weeks.** The share is not stored per week.
- **Contact outside Londa.** The comparison group is not contacted through Londa. Nothing
  stops staff reaching them another way, and the screen cannot know.
- **Whether a gap is chance.** The screen says it can be, and gives no test of it. A
  statistician should choose that test before anyone quotes a difference.
- **The every-door check on the 300 player set has an empty group this week.** The results
  spec covers the doors on a 700 player set where the group has two players.

## Next

Phase 7: the evidence pack and the audit log.

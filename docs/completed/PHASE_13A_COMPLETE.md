# Phase 13A: the pilot's tools

Built 2026-12-05, after the owner confirmed Phase 15's ten choices and said to carry on with
Phase 13.

**Phase 13 itself is not done and cannot be yet.** It needs one real operator, real files and 60
days, and no real player data is allowed until the Legal gate. What is built here is everything
the pilot will be run with, proven on sample data, so that the day an operator signs nothing has
to be built first. Every box of Phase 13 in the roadmap stays open. Each has its tool ticked
under it.

## 1. Where the files come from, and no personal contact detail (Imports)

On Imports the operator's admin sees "About your files", with two things to put on record:

- **The platform the files come from**, in their own words ("BetTech One"). One name for each
  operator. It can be changed.
- **That their files hold no personal contact detail**: no name, phone number, email, address or
  ID number. They say what they checked ("the nine exports of 30 November, the first 200 rows of
  each") and confirm. Once confirmed it cannot be taken back by the operator: the database
  refuses. Londa's own guard on every import still refuses a column that looks like a contact
  detail, whatever was confirmed.

## 2. Mapping templates (console, Pilots, Mapping templates)

- On an operator's pilot page the platform owner sees how each kind of file was matched: column
  names only, never a row. One press keeps a mapping as the template for that platform.
- The next operator that names the same platform starts its first file with those columns
  already matched. The name is compared loosely, so "BetTech One" and "bettech-one" are the same.
- A first file is still never committed unseen: the admin confirms the matching as before.
- Only the platform owner keeps or removes a template. The database refuses anyone else.

## 3. Judging the flags (Protect, "Judge the flags")

- A new tab on Protect lists every flag of the week, player by player, with the reason in words
  and three buttons: **Right**, **Noise**, **Not sure**, and a note.
- A verdict changes nothing about the player, the level or a lock. It is a record of whether the
  flag was right.
- Every verdict is kept, with who gave it, when, and the version of the rules that raised the
  flag. Changing your mind adds a new entry; the old one stays. The database refuses a change or
  a removal.
- "Still to judge" shows only the flags with no verdict yet.
- A read-only operator reads its verdicts and records none.

## 4. Tuning from the verdicts (Rules, "Flags judged")

- For each Protect signal: how many flags, how many judged, right, noise, not sure, and the
  share that were right out of right and noise.
- A signal shows a percentage only once 20 of its flags are judged right or noise. Under that it
  says "too few to say".
- Thresholds are changed on the Signals tab as before, which makes a new version of the rules.
  Each verdict carries the version it was given under, so the weeks before and after a change can
  be told apart.

## 5. What "kept" means (the operator's pilot page)

- Kept has meant a bet within 14 days of the week's Monday. That is Londa's starting value.
- The platform owner records what was agreed with the operator: 7, 14, 21 or 30 days, and who
  agreed it and when. The operator's Results, Desk and Keep screens then use that number and say
  it in words.
- It applies to past weeks as well as new ones, so the whole comparison reads on one definition.

## 6. Message wording in four more languages (console, Pilots, Message wording)

- isiZulu, isiXhosa, Afrikaans and Sesotho each have eight texts: the seven Keep drafts and the
  safer-gambling message. The platform owner types in what a translator supplies, with the
  English beside each one.
- A text is refused as it is saved when it carries a part in braces that the records cannot fill
  for that reason, when it does not say who it is from, or when it lacks the helpline number. A
  Keep draft must also carry 18+ and the word STOP.
- A language comes into use only when all eight texts are written **and** a first-language
  speaker is named as reviewer, with the day. The database refuses "in use" with no reviewer.
- Once in use, staff at every operator can copy drafts in it, and Rules names the reviewer. Taken
  out of use, it is offered nowhere.
- **No translation was written by me.** The four languages are empty. The test uses text marked
  "TEST STAND-IN" to prove the checks, and it is not kept.

## 7. The pilot page and the report (console, Pilots)

- **Pilots** in the rail lists every operator with a pilot and how many of the nine steps are
  done.
- An operator's pilot page shows the nine steps. A step is done when what it asks for is on
  record; nothing is ticked by hand:
  1. onboarded: licence checked, agreement recorded, pilot started;
  2. files matched and a mapping kept as a template;
  3. no personal contact detail confirmed;
  4. the Protect list judged, in three weeks;
  5. thresholds tuned (a later version of the rules exists);
  6. "kept" agreed and six complete weeks with a comparison group;
  7. two monthly packs made, and what their board would want written down;
  8. the four languages in use;
  9. hours saved, what they would pay, and their yes or no.
- **What was agreed:** the data processing agreement (signed on, by whom for each side, where the
  signed copy is kept; a day in the future is refused) and what kept means.
- **The counts:** files, weeks scored, flags judged by signal, the Keep result against the
  comparison group, protection work, packs and lists. They are taken inside the operator's own
  records and kept as numbers. The platform owner's side of the database reads those numbers and
  no flag, no player and no file. Londa takes them again every six hours while there is a pilot,
  and "Count again now" takes them at once.
- **What they told you:** what their board would want, hours saved, what they would pay, in their
  words. The audit log says which were written, never the words.
- **Yes or no to paying**, with who said it.
- **The pilot report:** one Markdown file with all of the above, to save as
  `docs/completed/PILOT_REPORT.md`. It names no player.
- When an operator leaves Londa, the pilot record is kept on Londa's side with its invoices, and
  the exit certificate says so.

## 8. Every action is audited

Fourteen new entries: a flag judged, the source platform named, no contact detail confirmed, a
template kept or removed, wording saved, brought into use or withdrawn, the agreement recorded,
kept agreed, answers saved, the decision recorded, the counts taken, the report downloaded. What
touches an operator is in the operator's own log as well as Londa's. What the clockwork counts is
under the name "Londa".

## 9. Proof

- `tests/e2e/pilot.spec.ts`, eight tests on the production build, all passing: the admin names
  the platform and confirms no contact detail, and cannot take it back; three flags judged right,
  noise and not sure, one changed with both entries kept, the database refusing a change; the
  agreement and what kept means recorded, the operator's Results following; counts read by the
  platform owner with no player on the page or in what is held; a mapping kept as a template and
  a second operator's first file starting from it; a language refused until whole and reviewed,
  used at the operator, then withdrawn; answers, the yes, the report read line by line and
  searched for sixty player codes; a read-only operator recording nothing.
- `tests/unit/pilot.test.ts`: the tallies and shares, the nine steps, the report's words, the
  wording checks. Unit tests: 329 pass.
- Screenshots in `screenshots/phase-13/`, light, dark and at 360 px, looked at.
- The whole browser suite on the production build: 188 passed, 2 failed and 9 did not run behind
  one of them. Both failures were an upload on Imports that never moved on to the next screen
  (`any-shape.spec.ts` and `imports.spec.ts`). The two files were run again by themselves: all 16
  tests pass, the 9 included. **Looked into on 2026-12-06 and a real fault found:** the upload button opens the browser's
  file window before the page's own code has arrived, and a file chosen in that moment was lost
  with nothing said. A test now holds the code back by a second and a half and chooses a file: it
  failed with the same stall, and passes since the upload control picks up a file that was chosen
  before it woke. Both import files run again: 17 of 17. The fault is older than this phase; a
  busy machine late in a long run made it show. That this is what happened in the long run is
  the likeliest reading, not a proven one. The suite was not run a second time from end to end.
- The test found four real faults while it was being written, all fixed:
  - Rules scrolled sideways on a phone once it had a fourth tab. The tab strip now scrolls inside
    itself.
  - Two verdicts given in the same instant could come back in either order. Verdicts now carry a
    running number.
  - The report download was written to the audit log twice for one press. It is a plain link now.
  - A chooser and a line of text shared one name in the page, so a test could not tell them apart.

## 10. Choices made here (confirmed by the owner, 2026-12-06)

1. **The three verdicts are Right, Noise and Not sure.** Not sure is counted and left out of how
   right a signal is.
2. **A signal needs 20 flags judged right or noise** before it shows a percentage.
3. **Kept may be 7, 14, 21 or 30 days**, and the agreed number applies to past weeks too.
4. **Only the platform owner sets what kept means**, after agreeing it with the operator. The
   operator reads it.
5. **One platform name for each operator.** An operator with two platforms would need two.
6. **The no-contact-detail confirmation cannot be withdrawn by the operator.**
7. **Every wording must carry the helpline number and say who it is from; a Keep draft also 18+
   and STOP**, in every language. STOP is kept as the English word because it is what sending
   tools act on. Say if a translated word should be allowed.
8. **A reviewed language is in use for every operator**, not for one.
9. **Londa counts a pilot every six hours.**
10. **The pilot record is kept when an operator leaves**, with the invoices.
11. **The pilot steps ask for three weeks judged, six complete weeks compared and two packs**,
    which are the roadmap's own numbers.

## 11. Not proven, and not built

- **The pilot.** No real operator, no real file, no real officer's verdict, no 60 days. Every
  figure in the screenshots is sample data.
- **The translations.** None exists. They need a translator and a named first-language reviewer
  for each of the four languages.
- **Whether an officer finds three buttons enough**, or wants to say more than a note holds. That
  is what the first sitting is for.
- **A template on a real platform's export.** The test changes one column name on the sample file.
- **The six-hourly count by the worker's own tick.** The test calls the same function with a
  chosen time.
- **Not built:** suggesting a threshold from the verdicts (the screen shows the tally and a
  person changes the number), verdicts on Keep reasons, more than one platform for an operator,
  and filling `docs/completed/PILOT_REPORT.md` by itself (the owner downloads it and saves it).
- **Still waiting on the owner:** the domain, then the box, then the Resend key. No email has
  gone through Resend.

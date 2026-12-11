# LONDA - ROADMAP (v0.2)

> Read with `TO_START_EVERY_SESSION.md` (rules and stack) and `DESIGN.md` (look, behaviour,
> screens). *Londa* is a working name.
>
> **The shape of this plan:**
>
> - **Validation track** runs alongside everything, starting today. It decides what gets built
>   after the demo.
> - **Part A (Phases 0 to 9)** builds the whole product on generated sample data: one demo
>   operator, no sign-in, every screen working, the real engine doing the real work.
> - **The Legal gate** sits between A and B. Nothing real crosses it unanswered.
> - **Part B (Phases 10 to 16)** makes it safe for a real operator: accounts, isolation, security,
>   a pilot on real data, scheduled imports, billing, launch.
> - **Part C** is a list of things we build only when a paying operator asks.

---

## Summary

Londa is a weekly working tool for mid-sized South African bookmakers. From a file export it
produces two lists (players about to leave, players showing signs of harm), enforces a lock so
the second list can never be promoted to, and writes a monthly evidence pack for the operator's
provincial board.

### The rules in one table

| Rule | In short |
|------|----------|
| The lock wins | Locked players never reach a promotion list, export or draft |
| Every flag explains itself | Behaviour, numbers and dates beside every score; rules versioned |
| A person decides | Londa never restricts, closes, sends or resolves on its own |
| Player codes, not people | No names, IDs, phones or emails are held |
| Harm signals never sell | No marketing use, no comparison group on Protect, no win-back after harm |
| Consent before contact | Opt-in required; opt-out is not consent |
| No diagnosis, no labels | "Showing risk markers", never a label |
| Honest numbers | Counts, comparison groups, "too few to say", data freshness |
| Sample data says so | The ribbon is on every generated screen |
| Tenant isolation | `org_id` everywhere; platform access audited |
| AI is narrow and labelled | Filters and wording only; never sees a player row |
| Languages are checked by speakers | No machine-only translation ships |
| Audit what matters | Opens, exports, releases, rule changes, packs |
| Licensed operators only | Licence recorded at onboarding |
| The Legal gate | No real data until the five answers and a signed agreement |
| Casino never sells | Protection covers every game; promotion never covers a casino game until the attorney says |

### Roles

`retention_lead` · `protection_officer` · `operator_admin` · `viewer` · `platform_admin`.
A user may hold more than one role at one operator.

---

## Validation track (starts now, never stops)

*Goal: find out whether operators will pay for this before more than a demo is built.*

- [ ] Send the "Ask for 20 minutes" email to seven mid-sized operators.
- [ ] Message the CRM, retention and compliance heads at the same operators on LinkedIn.
- [ ] Hold five conversations. Ask the same questions each time:
  - [ ] What do you use today for CRM and for at-risk player checks?
  - [ ] Who decides which players get a bonus, and how long does it take?
  - [ ] Has your board asked for evidence of responsible-gambling controls?
  - [ ] Could you export deposits, bets and withdrawals as files without personal details?
  - [ ] What would a weekly list that kept 5% more players be worth to you each month?
  - [ ] What is your net revenue per active player each month, after winnings and bonuses?
  - [ ] How many players placed a bet in the last 30 days?
  - [ ] What do you pay today for CRM and compliance, in tools and in staff?
  - [ ] At what monthly price would this be an easy yes, and at what price a no?
- [ ] Write up each conversation the same day in `docs/validation/`.
- [ ] After five, write `docs/validation/DECISION.md`: the one problem at least three operators
      described without prompting, or the plain statement that there was none.

**Stop rule:** if five conversations produce no problem anyone would pay to fix, stop after
Phase 9 and do not start Part B.

**Feeds back into the plan:** which platform exports exist (Phase 1 and 13), which signals matter
(Phase 3), what the board actually asks for (Phase 7), and price (Phase 15).

---

# PART A - THE WHOLE PRODUCT ON SAMPLE DATA (Phases 0 to 9)

*Goal: a working product a stranger can click through, running the real engine on a generated
bookmaker, honest about being a demo.*

---

## Phase 0: Foundations (shipped 2026-12-03)
*Goal: a correct skeleton with the rules already in it.*

### 0.1 Project
- [x] Next.js (App Router, no `src`), TypeScript strict with `noUncheckedIndexedAccess`.
- [x] Tailwind v4, tokens from `DESIGN.md` section 2 in `app/globals.css`, both themes, no flash.
- [x] The three faces self-hosted (Plex Sans, Plex Mono, Source Serif 4).
- [x] A base reset that removes every browser default, the first `components/ui/` primitives
      (button, input, menu, dialog, tooltip), and a lint rule that refuses a raw form element
      outside `components/ui/` (`DESIGN.md` 6.1).
- [x] Folder layout:
  ```
  app/            routes: (marketing) (app) (platform) (auth)
  components/     ui/ (primitives) + feature folders
  db/             drizzle schema, client, queries, migrations, rls/
  lib/engine/     pure scoring: signals, rules, reasons, lock  (no db, no network, no Date.now)
  lib/import/     parse, map, validate, pii-guard, commit
  lib/sample/     the generator
  lib/guard/      promotable(), consent, roles
  lib/audit/      logAccess()
  lib/format.ts   money, dates, counts
  lib/clock.ts    the one injectable clock
  docs/           completed/, validation/, compliance/
  ```
- [x] Postgres in Docker, Drizzle client, first migration, `npm run db:reset`.
- [x] Vitest and Playwright wired, CI runs typecheck, tests and build.
- [x] `git init` with a `.gitignore` that keeps secrets and generated files out. Phases commit
      here.
- [x] `tests/unit/no-em-dash.test.ts` fails the build on a single em-dash.

### 0.2 The spine (build now, even for sample data)
- [x] `org_id` on every operator-scoped table from the first migration.
- [x] `audit_log` table and `logAccess()` called from every player page open and every export,
      and later from every release, review, rule change and pack (Rule 13). Rendering a list is
      not audited row by row: that would bury the entries that matter.
- [x] `lib/guard/promotable.ts`: the single function every list, export and draft must pass
      through. Stub the inputs now; the test that tries every door arrives in Phase 5.
- [x] `lib/clock.ts` and a rule that nothing else reads the time.
- [x] One time zone: every week, day and hour band is computed in `Africa/Johannesburg`, whatever
      offset a file carries. Weeks are ISO weeks, Monday to Sunday.
- [x] `SAMPLE_DATA=1` environment flag that turns on the ribbon and cannot be hidden by a role.

### 0.3 The shell
- [x] Rail, top bar, week picker, freshness line, sample ribbon, theme switch (`DESIGN.md` 5).
- [x] A demo role switcher in place of sign-in (Part A only), clearly labelled.

**Done when:** the app boots in both themes with the ribbon showing, the week picker moves, an
empty Desk renders from the database, and CI is green.

**Proven:** `docs/completed/PHASE_0_COMPLETE.md`. CI is written but has not run on a server yet:
the same steps pass on this machine.

---

## Phase 1: The sample bookmaker and the import (shipped 2026-12-03)
*Goal: a believable operator's files exist, and the real import pipeline reads them.*

### 1.1 The generator (`lib/sample/`)
- [x] Deterministic from a seed. Same seed, same bookmaker.
- [x] Default size: 5 000 players and 26 weeks for development; a 20 000 player set for the demo.
- [x] Writes the five files in the format of the Appendix: players, deposits, withdrawals, bets,
      bonuses, plus limits.
- [x] Realistic shape: most players small and occasional; a weekend football rhythm; daily lucky
      numbers regulars; month-end and mid-month deposit bumps; vouchers and instant EFT as the
      main deposit methods; a share of failed deposits.
- [x] **Planted players**, each a named pattern with a known answer, so the engine can be checked:
  - [x] Weekend bettor going quiet (Keep).
  - [x] New player with one deposit and nothing since (Keep).
  - [x] Big win withdrawn in full, then silence (Keep).
  - [x] Deposits climbing three weeks running (Protect).
  - [x] Many deposits in one night after losses (Protect).
  - [x] Repeated cancelled withdrawals (Protect).
  - [x] Declined card followed by vouchers (Protect).
  - [x] Average deposit halved against the prior six weeks (Keep, K2).
  - [x] Two failed deposits and no success since (Keep, K3).
  - [x] Bonus wagering met, then no deposit (Keep, K5).
  - [x] Missed the usual draw twice running (Keep, K6).
  - [x] Mostly betting between midnight and 05:00 (Protect, P5).
  - [x] Median stake doubled (Protect, P7).
  - [x] Deposit limit raised twice in a month (Protect, P8).
  - [x] Self-excluded player (locked).
  - [x] Player on a cooling-off break (locked).
  - [x] Exclusion applied the day after it was requested (marked late on `/exclusions`).
  - [x] Keep signal but no marketing opt-in (on Keep, not contactable).
  - [x] On both lists at once: a Keep signal and Protect at Watch (promotable, shown on both).
  - [x] Went quiet while at Concern (locked, and silent on Keep: the win-back case, Rule 5).
  - [x] Steady regular with no flags (neither list: the control for false alarms).
- [x] Every signal that is switched on has at least one planted player. P9 and P10 are off and
      have none.
- [x] A manifest file listing every planted player code and what it should trigger.

### 1.2 The import pipeline (`lib/import/`)
- [x] Streaming parse, no file loaded whole into memory.
- [x] Column matching with a saved mapping per operator.
- [x] Validation with Zod: types, ranges, dates in order, known enums. Bad rows are set aside
      with a reason, never silently dropped, never allowed to stop the good rows.
- [x] **PII guard:** refuse the file if any column looks like a name, a 13-digit SA ID number, a
      phone number or an email address. Name the column in the refusal.
- [x] Staged then committed in one transaction per file. Re-importing the same file changes
      nothing (idempotent on the row ids).
- [x] An `imports` record: who, when, file hash, rows read, rows set aside, date range covered.

### 1.3 Imports screens
- [x] `/imports` history and `/imports/new` four-step flow (`DESIGN.md` 8).
- [x] The freshness line reads from the newest committed import.

**Done when:** the generated files import through the screens, a file with a phone-number column
is refused by name, a re-import adds zero rows, and the freshness line shows the right date.

---

## Phase 2: The player model (shipped 2026-12-03)
*Goal: raw rows become the per-player facts the rules need.*

- [x] Daily rollups per player: deposits (count, total, by method, failed), bets (count, stake,
      payout, by product, by hour band), withdrawals (requested, paid, cancelled), bonuses, limit
      changes, and a running balance estimate.
- [x] **The balance is an estimate.** No file carries a balance. It is rebuilt from deposits,
      stakes, payouts, withdrawals and bonuses, starting from an unknown opening figure (taken as
      zero at the first row seen). It is stored and shown as "estimated", and the signals that
      rest on it (K4, P3) say so in their reason line.
- [x] **The market calendar.** For each `market_group`, the days a round or draw took place,
      inferred from all players' bets (a day counts when at least a set number of players bet on
      that group). K6 reads this. No fixture list is imported.
- [x] A per-player baseline: usual gap between bets, usual deposit size and frequency, usual
      products and markets, usual hours. Computed over a trailing window that excludes the last
      14 days, so recent behaviour is compared against the player's own normal.
- [x] Rollups rebuild only for the days an import touched.
- [x] `/players` table: code, registered, last active, products, lock state. Search by code.

**Done when:** rollups for the sample set build in under a minute, a planted player's baseline
matches the manifest, and re-running changes nothing.

---

## Phase 3: The engine (shipped 2026-12-03)
*Goal: signals, levels and reasons, all pure, all tested, all versioned.*

- [x] Each signal in the Appendix is one pure function: `(facts, baseline, thresholds, clock)`
      returns either nothing or `{ signalId, values, observedOn }`.
- [x] Reason templates turn a result into a sentence with real numbers and dates.
- [x] A **rule set** is a versioned document: which signals are on and their thresholds. Stored in
      the database, defaults shipped in code.
- [x] Level logic:
  - Keep: Likely (one signal), Very likely (two or more).
  - Protect: Watch (one signal), Concern (two or more, or any one marked serious),
    Act now (three or more including one marked serious).
- [x] A weekly **run**: for a given week, score every active player, store flags with the rule
      set version, and store nothing that cannot be regenerated.
- [x] Unit tests for every signal: fires on its planted player, stays silent on the steady
      regular, and behaves at the threshold edges.
- [x] A **check against the manifest**: the run must flag every planted player correctly and
      report how many unplanted players it flagged, by signal. That second number is the false
      alarm estimate and it goes in the phase document.
- [x] **Quiet after harm.** A player who was locked, or on Protect at Concern or Act now, at any
      time in the last 90 days (a rule set value) raises no Keep signal. Someone who stopped
      betting while in trouble is never listed as a player to win back (Rule 5). The run records
      how many players this silenced. A test proves it on the planted player.
- [x] Signals that are off exist in code and the run records that they were skipped and why:
      P10 (needs legal review) and P9 (needs session data, which no file in Appendix A carries).

**Done when:** all planted players land on the right list at the right level, the steady regular
is on neither, every flag carries a readable reason and a rule version, and the suite is green.

---

## Phase 4: The Desk, the two lists, the player page (shipped 2026-12-03)
*Goal: the daily work, on screen.*

- [x] Player row, reason line, level marks, the margin, lock tag (`DESIGN.md` 6). Built once,
      used everywhere.
- [x] `/desk` with the ledger line, both trays, Locked this week, Overdue, last week's line.
- [x] `/keep` and `/protect` with their filters, sorting and the differences `DESIGN.md` 8 sets
      out (no offer field and no comparison group on Protect).
- [x] `/players/[code]`: the trace with flags in the margin, reasons expandable to their rule,
      the rhythm chart, the action log. Opening it writes an audit row.
- [x] Assign an owner to a row. Mark a Keep player contacted (channel, offer). Record an action
      on a Protect player (the fixed action list plus a required note).
- [x] The week picker moves every one of these screens to an earlier run.
- [x] **Frozen weeks** (shipped 2026-12-04). A week's lists can be scored again during the
      calendar week they were first built in. After that they are frozen: no import and no rule
      change alters the players, the reasons or the rule set version. The screens say so.
- [x] **The player timeline** (shipped 2026-12-04). On the player page, one line of time read
      from the runs and the audit log: each change of place on a list, each lock and release,
      the work recorded, and who opened the page. Each role sees its own part.
- [x] **Locked players are not on the Keep list.** They appear in Locked this week on the Desk
      and on `/players` with the lock tag. A Keep player with no marketing opt-in stays on the
      list, marked "No marketing consent", with no contact action.
- [x] **What each role sees** (Appendix F), enforced on the server:
  - Retention lead: Protect rows show the code, the level and the lock tag, with no reason line.
    For a player locked for a Protect reason, under review, excluded or on a break, the player
    page is reduced to the head and the lock reason category: no trace, no chart, no reasons.
    For any other player the trace shows without Protect annotations.
  - Viewer: rows on the Desk are not links, and the player page is refused.

**Done when:** a user goes Desk to a Protect row to the player page, sees the exact rows that
raised the flag, records an action, and the Desk reflects it without a reload.

---

## Phase 5: The lock, consent and exclusions (shipped 2026-12-03)
*Goal: the feature that justifies one system instead of two.*

### 5.1 The lock
- [x] `promotable(player, week)` returns yes, or no with a reason from a fixed list: on Protect at
      Concern or Act now, self-excluded, on a break, under review, no marketing consent, in that
      week's comparison group (Phase 6).
- [x] **Under review** is a recorded act: a protection officer places a player under review with
      a required note, and ends the review with another. Both are audited. Nothing else creates
      or ends this lock.
- [x] A lock is created by the weekly run and by imports that carry an exclusion or a break.
- [x] **Release** is a recorded act by a protection officer with a required note, and only after
      the player has been clear of Concern-level flags for the set period (default 30 days).
      Self-exclusion and breaks cannot be released here at all: they end when the operator's own
      record says they end.
- [x] The lock moment in the interface (`DESIGN.md` 4).

### 5.2 Consent and exclusions
- [x] Consent ledger from the players file: opted in or not, channel, date, source import.
- [x] The players file is a snapshot. History (when consent changed, when an exclusion appeared
      or ended) is built by comparing each import with the one before, and each change keeps the
      import it was first seen in.
- [x] `/consent` and `/exclusions` screens. Exclusions not applied on the day requested are marked.
      The file does not say who applied an exclusion, so the screen does not claim to.

### 5.3 Promo lists
- [x] `/lists/new`: the builder with the held-back panel that cannot be collapsed. The panel
      counts every `promotable()` refusal by reason, the comparison group included.
- [x] Saved lists, with their filter sentence and counts.
- [x] Export: player codes only, stamped with the import date, refused if the import is stale,
      audited.

### 5.4 The test that tries every door
- [x] One integration test enumerates every route and action that can output a set of players
      for contact (list preview, list export, Keep export, message draft, any future one) and
      asserts that no locked or unconsented player code appears in any of them. Adding a new
      door without adding it to this test fails CI.

**Done when:** a planted Protect player cannot be put on a promo list by any path, the held-back
panel names them and why, a release requires a note and appears in the audit log, and the
every-door test is green.

---

## Phase 6: Results you can believe (shipped 2026-12-03)
*Goal: show whether contacting players kept them, without fooling anyone.*

- [x] Each week, a set share (default 10%) of the Keep players who are promotable goes into the
      **comparison group**, chosen by a deterministic hash of player code and week. They are
      visible, greyed, and cannot be contacted through Londa that week: `promotable()` refuses
      them with the reason `comparison_group`, so the every-door test covers them too.
- [x] The words: "comparison group" always means this. "Held back" is used only for players a
      promo list refused (Phase 5.3). The two are never mixed on screen.
- [x] Outcome: did the player place a bet within 14 days.
- [x] Results tab on `/keep`. The comparison is **everyone open to contact** (promotable and not
      in the comparison group, whether or not staff reached them) against the comparison group.
      Staff choose whom to contact, so "contacted" alone is not a fair group: it is shown as a
      count inside the first group, never as the headline.
- [x] Two views: each week on its own, and a rolling window (default the last 8 weeks pooled),
      because one week's comparison group at a mid-sized operator is a handful of players. Under
      a minimum group size either view says "too few to say" instead of a percentage.
- [x] Protect results are counts of actions and time to first action only. No comparison group,
      no "effect" claim (Rule 5).
- [x] The Desk's last-week line reads from these.

**Done when:** on the sample set the results tab shows both groups with counts for at least
eight past weeks and for the pooled window, a small week says "too few to say", no player in a
comparison group appears in any promo list or export, and no locked player is ever in one.

---

## Phase 7: The evidence pack and the audit log (shipped 2026-12-04)
*Goal: the document an operator hands to its board.*

- [x] `/evidence/[month]` as a document sheet: operator name and licence number, period, players
      flagged by level, time from flag to first action (median and longest), actions by type,
      exclusions and breaks handled and whether same-day, promotions withheld by the lock, rule
      set versions in force, imports covering the period, a signature block.
- [x] Every figure in the pack is a query over stored records, not a stored number.
- [x] Generate, review, **sign** (named protection officer, timestamp). A signed pack is frozen:
      the HTML and its hash are stored and later data changes do not alter it.
- [x] Clean print in black on white with the level marks intact. The sample ribbon prints.
- [x] `/audit`: who opened, exported, released, changed or generated what, filterable, exportable
      (and that export is itself audited).
- [x] **The audit log is sealed** (shipped 2026-12-04). The database seals each entry to the one
      before it as it is written and refuses a change or a removal. `/audit` shows the newest
      seal and has a check that works every seal out again and says where the chain breaks. A
      signed pack prints the seal of its day, and the check says when a pack's seal is gone
      from the log. The export carries each entry's seal.

**Done when:** a month's pack generates from the sample data, prints to four clean pages, can be
signed, and stays byte-identical after a later import.

---

## Phase 8: Rules screen, message drafts, plain-language filters (shipped 2026-12-04)
*Goal: the three things that make it pleasant, built last because none of them proves the core.*

### 8.1 Rules
- [x] `/rules`: every signal with its definition, threshold, on or off, and this week's count.
- [x] Changing a threshold within its permitted range shows a preview: how last week's lists
      would have differed. Saving creates a new rule set version, audited. The next run uses it.

### 8.2 Message drafts
- [x] Templates per Keep reason, in English, with tokens. Staff copy the text into their own
      sending tool. Londa sends nothing.
- [x] Other languages are empty slots marked "Awaiting review by a first-language speaker" until
      a reviewer is named and has approved the wording.
- [x] No template exists for any Protect reason except the safer-gambling message, whose wording
      is fixed and carries the national helpline (verify the number at build).

### 8.3 Plain-language filters (AI, off by default)
- [x] An adapter that turns a question into a filter object from the list builder's own schema.
      It is given the schema and the question. It is never given a row.
- [x] The result is shown as an editable filter sentence before anything runs.
- [x] Off unless the environment has a key and the operator admin has switched it on.

**Done when:** a threshold change previews and versions correctly, an English draft copies with
its tokens filled, an unreviewed language cannot be used, and with AI off the product is whole.

---

## Phase 9: States, small screens, print, the demo gate (complete 2026-12-04)
*Goal: a stranger can walk the whole product with nothing broken.*

- [x] Loading, empty, stale, blocked, error and read-only states on every screen (`DESIGN.md` 9).
      2026-12-04.
- [x] 360px and 820px passes, measured by a test that walks every route and fails on sideways
      scroll, not judged by eye. 2026-12-04 (`tests/e2e/walk.spec.ts`).
- [x] Dark theme pass. Print pass on the pack, a player page and a list. 2026-12-04.
- [x] Keyboard pass and an automated accessibility sweep. 2026-12-04.
- [x] The landing page, built from real screens with the ribbon showing. 2026-12-04. The
      contact address is still to be set.
- [x] **The marketing page** (asked by the owner, 2026-12-09 and 2026-12-11). The landing page
      rebuilt to explain Londa with nobody there to explain it: what it is and who it is for, the
      three questions it answers, how a week goes, Keep, results, Protect, the lock, the pack, what
      each role gets, the rules, the files, the data, what it does not do, the pilot's sixty days
      and questions. Ten real screens, each also as a phone shows it, retaken by
      `scripts/landing-shots.mjs`. `tests/e2e/landing.spec.ts` holds it at three widths in both
      themes with an accessibility sweep. It says in public that the pilot is free for 60 days and
      that a pilot is hosted in South Africa: both the owner's decisions, to confirm before the
      address is given out. 2026-12-11.
- [x] **Rows that open** (asked by the owner, 2026-12-11: "should be able to click and view some
      info in a nice modal", "that fits into our branding, nothing should just be the default").
      A record card (`components/ui/Dialog.tsx`, DESIGN.md 6) with the ledger's margin, a stamp, ruled
      facts and a foot. Audit, Messages sent, Exclusions (self-exclusions, breaks, Protect locks),
      Consent and Team rows open one. Players, Imports, Promo lists, Evidence and invoice rows go to
      their page from anywhere on the row. On the marketing page each signal opens its rule.
      `tests/e2e/records.spec.ts`. 2026-12-11.
- [x] **Rows that open, the rest** (2026-12-11). Record cards for a file a connector read, a key, a
      version of the rules, a signal as judged, a piece of background work, a person and a platform
      owner. In the platform console the operators, pilots, breaches, billing, overview and an
      operator's invoices go to their page on a click anywhere. Tables of figures only (weekly
      results, daily seals, the table behind a chart) stay as they are: DESIGN.md says why.
- [ ] Rows that open, what is left: an operator's staff and a pilot's signals in the platform
      console, the plans table, and the support visits list in Settings.
- [x] **Clocks on the Protect list.** Act now within 1 working day, Concern within 3, Watch
      within 5, in South African working days. A clock on every row, Due today and Overdue on
      the Desk, on time in the results and the pack. Shipped early, 2026-12-04
      (`docs/completed/PLATFORM_AND_INSIGHTS_COMPLETE.md`).
- [x] **Results that say whether they are chance.** Fisher's exact test and a permutation test,
      said in words; worth as average deposits over 14 days, as the owner set it. Shipped early,
      2026-12-04.
- [x] **Charts, the games a player plays, and downloads in PDF, Excel and CSV.** Shipped early,
      2026-12-04. The print pass below still covers the player page.
- [x] **Requests to the platform owner.** Reopen a frozen week, re-issue a signed pack: asked
      with a note, granted or declined with a note, all audited. The audit log stays locked for
      everyone, the platform owner included (confirmed by the owner, 2026-12-04). Shipped early.
- [x] **The sent-campaign check.** A seventh file: what the operator's own tool sent, and to
      whom. Londa names every message that reached a locked, excluded or no-consent player,
      and the pack counts them. Proven on a generated campaign file. 2026-12-04.
- [x] A written demo script in `docs/DEMO.md`: seven minutes, Desk to pack. 2026-12-04.
- [x] `docs/completed/PART_A_COMPLETE.md` including the false-alarm numbers from Phase 3. 2026-12-04.

**Done when:** someone who has never seen it follows the demo script unaided on a laptop and a
phone, in either theme, and reaches the signed pack with no dead end. **This is the Part A gate.**

- [x] Followed by a machine on a laptop and a phone, in both themes, 2026-12-04
      (`tests/e2e/demo.spec.ts`).
- [ ] Followed unaided by a person who has never seen it.

---

# THE LEGAL GATE

*Nothing in Part B touches real player data until every box here is ticked in writing.*

- [ ] A South African gambling attorney has answered:
  - [ ] Does a tool that only reads player data need a manufacturer licence or board approval?
  - [ ] Are the February 2026 exclusion-register amendments in force, and what must operators do?
  - [ ] What must our data-processing agreement contain under POPIA?
  - [ ] Do POPIA's automated-decision rules apply to harm flags that a person reviews?
  - [ ] **Every game** (asked 2026-12-04): may Londa process and score casino-style play (slots,
        live casino, table games, crash and instant games), lucky numbers and virtual sports for a
        South African licensee, given the NGB's position of 27 February 2026 and *Supabets v Casino
        Association* (SCA, October 2025)? May a retention list ever include those products?
- [ ] The attorney has reviewed the signals marked "needs legal review" and said which may be
      switched on.
- [ ] A data-processing agreement template exists and the first pilot operator has signed it.
- [ ] `docs/compliance/` holds: the data map, the retention schedule, the breach procedure, and
      the list of every sub-processor.
- [ ] The Validation track's `DECISION.md` names a problem worth building Part B for.

---

# PART B - SAFE FOR A REAL OPERATOR (Phases 10 to 16)

*Goal: the same product, behind real accounts and real isolation, proven on one operator's data.*

---

## Phase 10: Accounts, operators, roles (complete 2026-12-04)
- [x] Better Auth: email and password, verification, reset. The demo role switcher is removed
      from every non-sample environment. 2026-12-04.
- [x] Operators (`orgs`) with profile, province, licence number and licensing board. 2026-12-04.
- [x] Membership with the five roles; invite and activate; one user, several roles. 2026-12-04.
- [x] TOTP 2FA, required for protection officers, operator admins and platform admins. 2026-12-04.
- [x] Route guards and server-action guards per role. Viewers get absent actions, not disabled.
      2026-12-04.
- [x] Platform console: create an operator, record the licence check, suspend. 2026-12-04.
- [x] **Integrations page** (2026-12-04) in the platform console, for the platform owner (asked by the owner,
      2026-12-04). Each integration has one card: configure it, **Test** it with a real call
      that says plainly what worked or failed, and switch it on or off. Keys are entered here,
      never shown again after saving, encrypted at rest (Phase 12), and every change and test
      is audited. First cards:
  - **AI:** Claude or OpenAI, one chosen at a time, with the model. Replaces the keys in `.env`
    (OpenAI is in use today). An operator admin still switches the assistant on for their own
    operator; a model is never given a player.
  - **Email, Resend:** the sender for sign-up, verification, reset and invites in this phase,
    and the Monday email in Phase 14. Test sends a message to the platform owner.
  - Later cards as they are built: the evidence seal sent outside (Phase 14), CRM lock checks
    (Phase 14), live platform feeds (Part C). Each one is a card here, not a setting in code.

**Done when:** each role signs in to the right view, a retention lead is refused a lock release
by the server and not just the screen, and a second operator's user sees none of the first's data.

---

## Phase 10A: Every game (asked by the owner, 2026-12-04; complete 2026-12-04)
*Goal: Londa protects a player whatever they play: sport, racing, numbers, virtuals, slots, live
casino, table games, crash. Players choose what to play, and SA bookmakers offer almost all of it.*

Built before Phase 11 at the owner's request, while the Legal gate's answers are awaited. It sits
before Phase 13 because the pilot's real exports must be read with it. The research behind it is
in `docs/research/EVERY_GAME.md`.

**Two lines that do not bend:**

- **Protection covers every game.** Harm on a casino product is flagged like harm anywhere.
- **The operator chooses what to promote, and casino needs a grant** (owner's decision,
  2026-12-04). Sports, horse racing and lucky numbers are the operator admin's own switches.
  Casino products (slots, live casino, table games, crash and instant) and virtual sports are
  promoted only after the operator asks and the platform owner grants it, which waits on Legal
  question 5. Until then the guard refuses them, like the lock. A player who plays nothing the
  operator promotes is held back from every list.

### 10A.1 What a player plays
- [x] Products named, not lumped: `sports`, `horse_racing`, `lucky_numbers`, `virtual_sports`,
      `slots`, `live_casino`, `table_games`, `crash_instant`, `other`. Grouped as **betting**
      (sports, racing, virtuals), **numbers** and **casino**. The old three still import.
- [x] **games.csv**, the operator's game list: `game_id, game_name, product, provider`. A bet or
      a session names its game; the list says what it is. (The column is `game_name`, not `name`:
      the personal-detail guard refuses any column called name.)
- [x] **sessions.csv**, one row per player per game session: `session_id, player_code, game_id,
      started_at, ended_at, rounds, staked_cents, won_cents, bonus_staked_cents, max_stake_cents`.
      The way casino play comes in: hundreds of spins an hour stay one row. Through the same
      import (matching, validation, the personal-detail guard, one transaction, re-import adds
      nothing, audited).
- [x] **Sittings:** sessions on any game joined when the gap between them is under 15 minutes.
      Time played is measured in sittings, as a person lives it.
- [x] The player model gains, per day and per product: time played, time after midnight, rounds,
      staked, won. The market calendar reads scheduled products only.

### 10A.2 Signals for every game (Appendix B)
- [x] **P9 Long sittings** switched on where sessions arrive.
- [x] **P5 Night play** counts time played after midnight as well as bets.
- [x] **P7 Stakes climbing** compares each product with itself: a R2 spin is not a R200 bet.
- [x] **P11 Chasing losses** (serious): after a losing sitting, another within an hour at double
      the stake per round.
- [x] **P12 Fast play:** long stretches at a pace no person can weigh up.
- [x] **P13 Drift to casino:** a betting or numbers player whose stake moves to casino products.
      Players who mix the two carry the highest risk in the research.
- [x] **P14 Losses beyond usual:** a week's net loss far above the player's own usual week.
- [x] **P15 Time climbing:** weekly time played up three weeks running.
- [x] K6 (missed the usual) reads scheduled products only.
- [x] Each new signal has a switch and one threshold on the Rules screen, a reason line, a planted
      player, and a test.

### 10A.3 The guard
- [x] Promo lists target a promotable product (sports, racing, lucky numbers). Casino products
      and virtual sports cannot be chosen, and an export carrying one is refused.
- [x] No draft offers free spins. A test reads every template.
- [x] The held-back panel and the doors test cover the new refusal.

### 10A.4 Screens
- [x] **Player page, How they play:** each product with time, rounds, staked, net, and the share
      of the player's stake; the week's sittings with start, length, pace and net; the **play
      clock** (hours this week, how many after midnight); **cost per hour** (net loss per hour
      played).
- [x] **The product journey** on the player's timeline: first play on each product, and the week
      the stake moved.
- [x] **Desk:** Protect counts by product group, and the players at risk on casino products.
- [x] **Protect, Keep and Players** filter by product group.
- [x] **Evidence pack:** Protect by product group, sittings over four hours, and what was
      refused for casino promotion.
- [x] **Imports:** the two new files, with what each one switches on.

### 10A.5 The sample bookmaker plays everything
- [x] The generator writes games.csv (a catalogue across every product) and sessions.csv, and
      regular players spread over every product.
- [x] Planted players for every new signal, a steady slots regular who is on no list, and a
      sports bettor drifting to crash games. The manifest says what each must trigger.
- [x] `docs/DEMO.md` gains a casino player's walk.

### 10A.6 The operator chooses what to promote (owner's decision, 2026-12-04)
- [x] Each operator holds the products it promotes. Sports, horse racing and lucky numbers start
      on, and the operator admin switches each on or off on Settings, audited.
- [x] Casino products and virtual sports: the operator admin asks, the platform owner grants or
      declines with a note (the request screens of Phase 9), and only then can the operator switch
      the product on. The grant screen says Legal question 5 is open. A grant can be taken back.
- [x] The guard reads the operator's choice everywhere a product is checked: the list builder,
      saved lists at export, Keep contacts, the doors test and the plain-language filters.
- [x] A player who plays nothing the operator promotes is held back ("Plays nothing promoted"),
      virtual-sports-only players included.
- [x] No draft offers free spins, whatever is switched on (a test reads every template).

### 10A.7 Files in any shape (owner's direction, 2026-12-04: "really smart and dynamic")
- [x] Columns matched by meaning, not only by name: words a field goes by (customer, client,
      punter, wager, turnover, winnings, and so on), abbreviations (amt, dt, txn, ref), and what the
      values look like. A saved match still wins.
- [x] Each column is read in its own layout, guessed from its values and shown on the Match step
      with an example: times (ISO with or without offset, 2026-11-28 22:47, 28/11/2026 22:47,
      11/28/2026, epoch seconds or milliseconds) in the operator's time zone; money in rand
      (R 1 500,00 or 1,500.00) or in cents; yes or no as true, yes, y, 1 and their opposites.
- [x] The operator's own words for products, statuses, methods and channels are matched to
      Londa's ("Casino - Slots", "Aviator", "Sportsbook", "Declined - insufficient funds"), shown
      for the admin to confirm or change, and words found only later in the file are offered at
      the check, not silently dropped.
- [x] Files separated by commas, semicolons, tabs or pipes.
- [x] Every choice is remembered per operator and file, so week two needs no clicks.
- [ ] Not yet: Excel workbooks (.xlsx) read directly, and asking the assistant about columns
      Londa cannot place (sending column names and value shapes only, never values).

**Done when:** every planted player of every product lands on the right list at the right level,
the steady slots regular on neither; a promo list for a casino product cannot be built or
exported; the player page shows how a casino player plays; and the suite is green. For 10A.6, an
operator's promoted products decide every list, and casino cannot be switched on without a grant.
For 10A.7, a sample exported in a different shape (other column names, rand, local times,
semicolons, the operator's own product words) imports to the same figures as the standard one.
10A.1 to 10A.5 shipped 2026-12-04, 10A.6 and 10A.7 the same day: see
`docs/completed/PHASE_10A_COMPLETE.md`. Ticked 2026-12-04.

---

## Phase 11: Isolation and scale (complete 2026-12-05)
- [x] Row-Level Security on every operator-scoped table, forced, with the request path running as
      a role that cannot bypass it. A test connects as that role and proves: no context means no
      rows, operator A cannot read or write operator B, platform access works only with the
      audited flag. *(The flag is a platform owner's membership, checked by the database. Player
      records have no platform policy at all.)*
- [x] Imports and weekly runs move to background jobs (`pg-boss`) with progress on screen.
- [x] Load test with a file set ten times the demo size. Record import time and run time. Add the
      indexes the query plans ask for, not ones guessed in advance. *(50 000 players, 4.4 million
      rows: files 12 min 26 s, model 7 min 8 s, 14 weeks 6 min 56 s. One covering index and one
      query rewritten.)*
- [x] Rollups and runs resume cleanly after being interrupted. *(A worker killed three times mid-work
      ends in the same database as an import nobody interrupted.)*

**Done when:** the isolation test is green as the restricted role, and a ten-times data set
imports and scores within a time written down in the phase document. Both shown in
`docs/completed/PHASE_11_COMPLETE.md`. Ticked 2026-12-05.

---

## Phase 12: Security and data handling (built 2026-12-05; two boxes wait on the owner)
- [ ] Hosting in a South African region. Encrypted disks and backups. A restore drill, timed.
      *(Not hosted yet. Decided by the owner on 2026-12-05: a VPS in South Africa, one box, Docker
      Compose, Caddy in front. The files and runbook are in `infra/prod/`, proved in Docker on the
      development machine. Still owed: the box itself, and encrypted disks. Built and done on the development
      machine: sealed backups, and the restore drill, timed at 5.8 s for 746 088 rows. The twelve
      things the hosting must meet are in `docs/compliance/HOSTING_AND_BACKUP.md`.)*
- [x] Security headers, rate limits on sign-in and import, upload size and type limits.
- [x] Secrets out of the repository; integration credentials encrypted at rest. *(A test fails if
      a tracked file ever holds a key.)*
- [x] Retention: raw rows kept for a set period agreed in the DPA, then pruned by a job that
      reports before it deletes. Signed evidence packs are kept. *(The period is per operator,
      recorded by the platform owner, with no default. Deletion waits for an operator admin's word.)*
- [x] **Operator exit:** one action exports an operator's records and deletes their data, with a
      certificate of what was removed. *(The audit log is kept, and the certificate says so.)*
- [x] A breach register and a drafted notice. *(Drafts, with four questions for the attorney in
      `docs/compliance/BREACH_RESPONSE.md`.)*
- [ ] An outside security review before the pilot. Fix what it finds; list what it could not test.
      *(Not done. An internal review was: nine findings, eight closed, the rest written as accepted
      risks in `docs/compliance/SECURITY_REVIEW.md`, with what an outside review should test.)*

**Done when:** a restore from backup has been done and timed, the exit action has been proven on
a throwaway operator, and the review's findings are closed or written down as accepted risks.
*(All three are true of what could be done here, shown in `docs/completed/PHASE_12_COMPLETE.md`.
The phase is not ticked as complete until the hosting and the outside review are done.)*

---

## Phase 12A: The platform owner's console (built 2026-12-05, asked for by the owner)
- [x] **Overview:** what is waiting on the platform owner, and every operator in counts and dates
      (players, raw rows, last import, newest week, list sizes, sign-ins, use). No player's record
      is read: the counts come from a database function that answers only to a platform owner.
- [x] **Support access:** the platform owner works inside one operator for 60 minutes, with a
      reason, as its "Londa support" member. A banner on every screen; every step in the
      operator's audit log; the operator sees each visit on Settings. Team changes, retention
      deletion, requests and promo list exports stay the operator's own.
- [x] Opening an operator's record is audited, once a day for each person and operator.
- [x] Correct an operator's details, with a reason, recorded on both sides.
- [x] **People:** everyone with a sign-in across operators; lift a hold, sign out everywhere, reset
      a platform owner's sign-in.
- [x] **Londa's team:** invite and remove platform owners.
- [x] **Background work** across operators, read only.
- [ ] An operator's switch to allow support access only when it says so. *(Not built: the owner
      to decide. The attorney to say whether the DPA must mention support access.)*
- [ ] A notice from Londa to every operator. *(Not built.)*

See `docs/completed/PHASE_12A_COMPLETE.md`.

---

## Phase 13: The pilot
*Goal: one real operator, real files, real lists, for 60 days.*

**The tools are built (2026-12-05, Phase 13A, `docs/completed/PHASE_13A_COMPLETE.md`), proven on
sample data. The pilot itself waits for a real operator and the Legal gate, so every box below
stays open; the tool for each is ticked under it.**

- [ ] Onboard the pilot operator. Record the licence. Sign the DPA.
  - [x] Tool: the agreement recorded on the operator's pilot page in the console. (2026-12-05, Phase 13A)
- [ ] Build their column mapping from a real export. Write down which platform it came from and
      keep the mapping as a reusable template.
  - [x] Tool: the admin names the platform on Imports; the platform owner keeps a mapping as a
        template, and the next operator on that platform starts from it. (2026-12-05, Phase 13A)
- [ ] Confirm with them, on a sample of their own file, that no personal contact detail is present.
  - [x] Tool: the admin confirms it on Imports, saying what was checked. It cannot be withdrawn. (2026-12-05, Phase 13A)
- [ ] First run on real data. Sit with their protection officer and go through the Protect list
      row by row: which flags are right, which are noise. Record every verdict.
  - [x] Tool: Protect, "Judge the flags": right, noise or not sure on every flag, each kept. (2026-12-05, Phase 13A)
- [ ] Tune thresholds from those verdicts. Version the rule set. Repeat for three weeks.
  - [x] Tool: Rules, "Flags judged": the verdicts by signal, each with the rules version. (2026-12-05, Phase 13A)
- [ ] Agree what "kept" means for them and run the comparison group for at least six weeks.
  - [x] Tool: kept as 7, 14, 21 or 30 days, recorded by the platform owner, used by Results. (2026-12-05, Phase 13A)
- [ ] Produce the first two monthly packs. Ask what their board would want that is missing.
  - [x] Tool: their answer is written down on the pilot page and goes into the report. (2026-12-05, Phase 13A)
- [ ] **Drafts in four more languages.** A first-language speaker reviews isiZulu, isiXhosa,
      Afrikaans and Sesotho wording, is named as the reviewer, and the slots become usable.
  - [x] Tool: console, Message wording: typed in, checked, in use only when whole and a reviewer
        is named. No translation is written yet. (2026-12-05, Phase 13A)
- [ ] Write `docs/completed/PILOT_REPORT.md`: flag accuracy as judged by their officer, retention
      result with counts, hours it saved, what they would pay.
  - [x] Tool: the pilot page's nine steps, counts, their answers, their yes or no, and the report
        as one download. (2026-12-05, Phase 13A)

**Done when:** the pilot operator has used the lists for 60 days, the report exists with real
numbers, and they have said yes or no to paying.

---

## Phase 14: Scheduled imports and the weekly rhythm
- [x] A drop location per operator (SFTP) that is polled; new files import with the saved
      mapping. (2026-12-05, Phase 14A. An object-store bucket is in 14A's list, not built.)
- [x] The weekly run starts automatically after the import lands. (2026-12-05, Phase 14A)
- [x] A Monday email to each role: counts and a link, never a player code in the email body.
      (2026-12-05, Phase 14B. Written and kept until the email service is switched on.)
- [x] An alert to the operator admin when an expected file has not arrived. (2026-12-05, Phase
      14A. The email is written and kept until the email service is switched on.)
- [x] **The monthly pack on a schedule.** Generated on the first of the month and waiting for
      the protection officer's signature, with a reminder while it is unsigned. (2026-12-05, 14B)
- [x] **The lock, asked from outside.** A read-only address the operator's CRM and bonus engine
      ask before a promotion goes out: may this player be promoted, yes or no and why. Every
      question is audited. (2026-12-05, 14B: `/api/v1/promotable`, with keys the operator's admin
      makes on Settings.)
- [x] **The audit seal, kept outside.** The newest seal is sent each day to a place Londa cannot
      write to afterwards (the Monday email, or the operator's own store), so a log sealed
      again from end to end is caught without waiting for a signed pack. (2026-12-05, 14B: each
      day's seal is written down, goes out in the Monday email, can be fetched by the operator's
      own system, and can be held against the log on the Audit screen.)
- [ ] One run that shows the whole sentence below: a real Sunday night, a dropped file, Monday's
      lists and Monday's email. Each half is proven by itself (14A and 14B).
- [ ] A Monday email really sent (waits on the owner's Resend keys and domain).

**Done when:** a file dropped on Sunday night produces Monday's lists and email with no one
touching anything, and a missing file produces the alert instead.

### Phase 14A: Connectors (built 2026-12-05; the owner chose "both: SFTP drop on a files-only VPS and Londa pulls")
- [x] **The files box** (`infra/files/`): a second machine holding only SFTP. Keys only, one
      account for each operator shut into its own folder, Londa's one key, the box's fingerprint
      pinned. Set up, tested and switched on from Integrations.
- [x] **A drop folder:** the operator's system sends files; Londa looks every five minutes and
      clears what it has read.
- [x] **A fetch:** Londa signs in to the operator's own SFTP server on a schedule and reads what
      is new. Private addresses refused; the server's key confirmed by a person.
- [x] **Set up by the platform owner, switched on by the operator's admin**, who can ask for one
      on Requests. The database refuses an operator making or moving a connector.
- [x] **In by itself only when nothing is new** (columns matched before, no unknown word);
      otherwise held for a person on Imports. The same refusals as an upload.
- [x] **Files that are due and do not come:** said once to the operator's admins and counted on
      the platform owner's Overview; unsaid when they arrive.
- [x] **A connector that cannot be read:** said once, retried every 15 minutes, recovery recorded.
- [x] Every step in the audit log under the connector's name.
- [ ] The files box on real hosting, and Londa reaching it across the internet (waits on the
      owner buying the second VPS).
- [ ] A test of a fetch that signs in with a key, and of an operator's exit with a drop folder.
- [ ] An object-store bucket as a drop location.
- [ ] Fetching from a betting platform's own API, where one offers it (Part C's live feeds may
      replace this).

See `docs/completed/PHASE_14A_COMPLETE.md`.

### Phase 14B: The weekly rhythm and the lock asked from outside (built 2026-12-05)
The four boxes above marked 14B. See `docs/completed/PHASE_14B_COMPLETE.md`, whose seven
choices the owner confirmed on 2026-12-05. The first matters most: nobody is cleared from outside
while this week's lists have not been made.

---

## Phase 15: Plans and billing
- [x] Plans in a table the platform admin edits. Price comes from the Validation track and the
      pilot, not from a guess in this document. (2026-12-05. Hidden from operators until the
      owner switches them on.)
- [x] **The starting guess to test** (agreed with the owner, 2026-12-04). Not the price: the
      operator calls and the pilot set that. (2026-12-05: in the table as drafts.)

      | Tier | Active players | Monthly, excluding VAT |
      |---|---|---|
      | Starter | up to 20,000 | R15,000, and test about R10,000 in the calls |
      | Standard | 20,000 to 75,000 | R28,000 |
      | Large | 75,000 and up | R45,000 |

  - **Active players:** placed a bet in the last 30 days, counted from the operator's own
    imported files, averaged over three months, so a tier does not jump on one busy month.
  - **Flat monthly fee.** Never per message and never per flag: harm is not a revenue line.
  - **Pilot:** 60 days free (Phase 13). The first three operators then pay a founding price,
    about 40% off for a year, for feedback and a reference.
  - **Setup fee** of R10,000 to R20,000 for rule tuning and onboarding, from the fourth
    operator. The pilot operators pay none.
  - **The case rests on two legs.** Compliance first: the evidence pack, the sealed audit log
    and the locks, for less than a second compliance hire. Retention second: priced on the
    operator's net revenue per active player (not deposits), and checked against their own
    Results tab at the end of the pilot, not against an assumed 1%.
  - **Comparison:** one source put Optimove at $10,000 or more a month. Check it before it goes
    in a pitch.
- [x] Billing by invoice and EFT first. Card billing only when there are enough operators to
      justify it. (2026-12-05)
- [x] A trial that ends in read-only, never in deletion. (2026-12-05)
- [x] Londa's own details (company, VAT, bank, days to pay, days a pilot runs) kept in the
      console, not in code. (2026-12-05, asked for by the owner.)
- [x] The 60-day pilot run from the operator's page: started, reminded, given more time, ended.
      (2026-12-05, asked for by the owner.)
- [x] Active players counted month by month from the operator's own files. (2026-12-05)
- [x] The owner confirms the ten choices in `docs/completed/PHASE_15_COMPLETE.md`. (2026-12-05)
- [ ] The accountant reads a sample invoice before the first real one goes out.
- [ ] The prices are set and the plans made live, after the operator calls and the pilot.

**Done when:** a second operator can be onboarded, invoiced and paid without any code change.
Built and proven on the production build 2026-12-05: see `docs/completed/PHASE_15_COMPLETE.md`.

---

## Phase 16: Launch readiness
- [ ] Monitoring, uptime checks, error reporting with player codes scrubbed.
- [ ] A runbook: deploy, roll back, restore, rotate secrets, handle a breach.
- [ ] Support path and response times written down and shown in the product.
- [ ] The landing page updated with what is now true (a real result, with the operator's
      permission, or none).
- [ ] The name decided: meaning checked with a first-language speaker, trademark and domain clear.

**Done when:** three operators are live, paying, and using it weekly.

---

# PART C - ONLY WHEN A PAYING OPERATOR ASKS

- [ ] **Live platform integration** in place of files, one platform at a time.
- [ ] **Sending messages** through the operator's own WhatsApp or SMS account, under their
      consent records, with the lock in the send path.
- [ ] **A free-to-play prediction game** inside the retention side, after legal confirmation.
- [ ] **Cross-operator benchmarks**, anonymised, only with every operator's agreement.
- [ ] **National excluded-persons register** checks, if and when operators are given a way to
      query it.
- [ ] **Other African markets**, each with its own rule defaults and legal review.
- [ ] **A learned model** beside the rules, only once there is enough reviewed real data, only as
      a second opinion a person can see, and never replacing the reasons.

---

# APPENDIX

## A. File formats (what the operator exports)

All times ISO 8601 with offset. All money in ZAR cents as integers. `player_code` is the
operator's own stable code for the player and is the only identifier we receive.

**players.csv**
`player_code, registered_at, status (active|closed|suspended), marketing_opt_in (true|false),
opt_in_channel (sms|whatsapp|email|app|none), opt_in_at, self_excluded (true|false),
exclusion_requested_at, exclusion_applied_at, exclusion_ends_at, break_until,
deposit_limit_daily_cents, deposit_limit_monthly_cents`

**deposits.csv**
`deposit_id, player_code, at, amount_cents,
method (card|instant_eft|voucher|bank_transfer|wallet|branch_cash|other),
status (success|failed|declined)`

**withdrawals.csv**
`withdrawal_id, player_code, requested_at, amount_cents,
status (paid|cancelled_by_player|rejected|pending), completed_at`

**bets.csv**
`bet_id, player_code, placed_at, product, market_group, stake_cents, payout_cents, settled_at,
funded_by_bonus (true|false)`, optional `game_id`
(`market_group` is a league, a race meeting, a draw or a game name, for example "PSL" or "UK 49s
Teatime". `product` is one of sports, horse_racing, lucky_numbers, virtual_sports, slots,
live_casino, table_games, crash_instant, other.)

**games.csv** (optional, Phase 10A)
`game_id, game_name, product, provider`

**sessions.csv** (optional, Phase 10A)
`session_id, player_code, game_id, started_at, ended_at, rounds, staked_cents, won_cents,
bonus_staked_cents`, optional `max_stake_cents` and `product` (when a session names a game the
list does not carry). A session lasts at most 24 hours.

**bonuses.csv**
`bonus_id, player_code, granted_at, kind, amount_cents, wagering_met_at`

**limits.csv** (optional)
`player_code, at, kind (deposit_daily|deposit_monthly|stake|session), old_value, new_value`

The importer refuses any file with a column that looks like a name, an ID number, a phone number
or an email address.

What the files do not carry, and what follows from it:

- **No balance.** It is estimated (Phase 2). K4 and P3 rest on the estimate and say so.
- **No sessions without sessions.csv.** P9, P11, P12 and P15 need it; without it they are skipped
  and the run says so.
- **No fixture list.** The market calendar is inferred from the bets themselves (Phase 2).
- **No history in players.csv.** It is a snapshot, so changes are found by comparing imports.
- **No staff names.** Who applied an exclusion at the operator is not known to Londa.

## B. Signals (rule set v1 defaults)

These thresholds are starting points reasoned from first principles. They are not industry
standards and have not been tested on real data. Phase 13 exists to correct them.

**Keep signals**

| Id | Name | Fires when |
|----|------|------------|
| K1 | Rhythm break | Days since last bet is more than twice the player's usual gap, and at least 5 |
| K2 | Deposits shrinking | Average deposit over 14 days is under half the prior 6-week average |
| K3 | Failed deposits | 2 or more failed deposits in 7 days with no success since |
| K4 | Win and gone | Withdrew at least 90% of estimated balance after a win, no bet for 3 or more days |
| K5 | Bonus and gone | Bonus wagering met, no deposit within 7 days |
| K6 | Missed the usual | No bet on the player's usual league round or draw, twice running (market calendar) |
| K7 | New and stalled | Registered within 30 days, one deposit, no second within 10 days |

No Keep signal fires for a player who was locked, or on Protect at Concern or Act now, in the
last 90 days (quiet after harm, Phase 3). Like every figure here, the 90 days is a starting
point for Phase 13 to correct.

**Protect signals** (those marked serious raise the level on their own)

| Id | Name | Fires when | Serious |
|----|------|------------|---------|
| P1 | Deposits climbing | Weekly deposit total up 50% or more, three weeks running | yes |
| P2 | Deposit burst | 5 or more deposits in a day, and at least 3 times the player's daily norm | |
| P3 | Depositing after losses | Deposit within 30 minutes of estimated balance reaching near zero, 3 or more times in 7 days | yes |
| P4 | Withdrawal reversed | 2 or more withdrawals cancelled by the player in 14 days | yes |
| P5 | Night play | 40% or more of bets between 00:00 and 05:00 over 14 days, with at least 20 bets; or 5 hours or more of play after midnight in 14 days (sessions.csv, Phase 10A) | |
| P6 | Method switch after decline | Declined card or EFT followed by a voucher deposit within an hour, twice in 14 days | |
| P7 | Stakes climbing | Median stake at least double the prior 6-week median over 14 days, each product against its own (Phase 10A) | |
| P8 | Limit raised | Deposit limit raised or removed twice in 30 days | |
| P9 | Long sittings | Sittings of 4 hours or more, 3 or more times in 7 days (needs sessions.csv) | |
| P10 | Payday concentration | Most of the month's deposits in the 3 days after payday, balance emptied within 48 hours | **off: needs legal review** |

P10 is off because inferring pay or grant dates from deposits may amount to inferring something
sensitive about a person. It stays off until the attorney says otherwise.

**Every game (Phase 10A).** A sitting is play on any game with no break of 15 minutes or more.

| Id | Name | Fires when | Serious |
|----|------|------------|---------|
| P11 | Chasing losses | After a sitting that lost at least R500, another within an hour at double the stake per round, 3 or more times in 14 days (needs sessions.csv) | yes |
| P12 | Fast play | 3 hours or more in 7 days at 12 or more rounds a minute (needs sessions.csv) | |
| P13 | Drift to casino | Casino products under 20% of the stake in the 6 weeks before, 60% or more over 14 days, at least R1 000 staked | |
| P14 | Losses beyond usual | Net loss over 7 days at least 3 times the player's usual weekly loss, at least R2 000, and more than any week before it, with at least 3 weeks of history | |
| P15 | Time climbing | Weekly time played up 50% or more, three weeks running, from at least 5 hours (needs sessions.csv) | |

P5 counts time played after midnight as well as bets: it fires on 40% of either. P7 compares each
product with itself. K6 reads scheduled products only (sport, racing, numbers).

P8 needs the optional `limits.csv`. Without it the signal is skipped and the run says so.

## C. Lock reasons

`protect_concern` · `protect_act_now` · `self_excluded` · `on_break` · `under_review` ·
`no_marketing_consent` · `comparison_group`.

- `protect_concern` and `protect_act_now` are created by the weekly run and can be released by a
  protection officer after the clear period, with a note.
- `self_excluded` and `on_break` come from the players file and end only when the operator's own
  record ends them.
- `under_review` is placed and ended by a protection officer, each time with a note.
- `no_marketing_consent` and `comparison_group` are not locks in the interface (no lock tag), but
  they are refused by the same function and counted in the held-back panel. `comparison_group`
  lasts one week.

## D. Recorded actions (Protect)

`checked_in_by_phone` · `sent_safer_gambling_message` · `limit_offered` · `limit_set` ·
`break_applied` · `referred_to_helpline` · `reviewed_no_action_needed`. Each requires a note.

## E. Core tables

`orgs` · `org_members` · `imports` · `import_rejects` · `players` · `deposits` · `withdrawals` ·
`bets` · `bonuses` · `limit_changes` · `player_days` (rollups) · `player_baselines` ·
`market_days` (the inferred calendar) · `rule_sets` ·
`runs` · `flags` · `locks` · `lock_releases` · `consents` · `exclusions` · `assignments` ·
`contacts` (Keep) · `actions` (Protect) · `holdouts` · `promo_lists` · `list_exports` ·
`evidence_packs` · `audit_log`. Every one carries `org_id` except platform-level tables.

## F. Who can do what

| | Retention lead | Protection officer | Operator admin | Viewer |
|---|---|---|---|---|
| See the Desk | yes | yes | yes | yes |
| Work the Keep list | yes | read | yes | no |
| Work the Protect list | read (code, level and lock only) | yes | yes | no |
| Open a player page | yes (audited, reduced if locked) | yes (audited) | yes (audited) | no |
| Place or end a review | no | yes | no | no |
| Read consent | yes | yes | yes | no |
| Read exclusions | no | yes | yes | no |
| Team and settings | no | no | yes | no |
| Build and export promo lists | yes | no | yes | no |
| Release a lock | no | yes | no | no |
| Change rules | no | yes | yes | no |
| Sign an evidence pack | no | yes | no | no |
| Import files | no | no | yes | no |
| Read evidence packs and audit | no | yes | yes | yes |

A retention lead sees that a player is locked and the lock reason category, not the detailed harm
signals. They need to know not to contact the player. They do not need to know why in detail.
The trace would give the detail away, so for a locked player their player page is reduced to the
head and the lock category (Phase 4). A viewer sees player codes and reasons on the Desk but the
rows do not open. Someone holding two roles gets the wider view of the two.

## G. What we know about the field (December 2026)

- Global retention platforms and global player-protection vendors both exist, and at least two
  are active in South Africa. Londa's claim is fit and price for mid-sized operators, not a new
  category. Ask every operator what they use.
- Online casino-style games remain legally contested in South Africa. The NGB told the boards on
  27 February 2026 to stop approving remote game servers; the SCA held in October 2025 that a
  casino game is not a contingency under the Gauteng Act; some operators and boards disagree.
  Londa reads every product for protection (Phase 10A) and builds retention around sports,
  racing and lucky numbers only. Legal question 5 asks the attorney.
- A 20% national tax on online betting revenue has been proposed. If it passes, operator budgets
  tighten. Price with that in mind.

*Last updated: 2026-12-03 · v0.2 · Londa (working name)*

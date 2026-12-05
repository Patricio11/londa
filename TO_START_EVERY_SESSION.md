# TO START EVERY SESSION

Paste this file at the top of every build session. It is the always-on context and the rules that
do not bend. Read it with:

- `ROADMAP.md` - what to build, in what order, and how each phase is proven done.
- `DESIGN.md` - how it looks, how it behaves, screen by screen.

---

## 1. What we are building

**Londa** is a weekly working tool for mid-sized South African bookmakers. Every week it tells a
small team three things:

1. **Who is about to leave** (the Keep list), and why.
2. **Who is showing signs of harm** (the Protect list), and why.
3. **Who must not be promoted to** (the promo lock), enforced, not advised.

And once a month it hands the operator an **evidence pack**: a document they can put in front of
their provincial gambling board that shows the controls exist and were used.

> **Name:** *Londa* is a working name (isiZulu, to keep safe, to look after). It fits both halves of
> the product: keep the player, keep the player safe. Before it goes on anything public, check the
> meaning with a first-language speaker, and check trademark and domain. It is used everywhere in
> these docs so a rename is one find-and-replace.

**Who it is for:** the 25 or so licensed operators outside the two market leaders. They have a
betting platform, a marketing person or two, one compliance officer, and no data team.

**Who it is not for:** the two largest operators (they build their own), unlicensed or offshore
sites (we do not sell to them, ever), and players (this is an operator tool, there is no player app).

**Our edge is four things only:**

- **Works from a file export.** Value in the first week, no integration project.
- **One system for retention and protection.** A player flagged for harm drops out of every
  promotion automatically. Two separate tools cannot promise that.
- **Built on how South Africans actually bet.** Vouchers, instant EFT, payday rhythm, lucky
  numbers draws, the PSL calendar.
- **Evidence a board can read.** Plain documents, not dashboards.

**What we are not:** a betting platform, a games supplier, a payment processor, a bulk-messaging
tool, or a way to squeeze more money out of people who are in trouble.

---

## 2. People who use it

| Role | Who they are | What they do here |
|------|--------------|-------------------|
| **Retention lead** | CRM or marketing manager at the operator | Works the Keep list, builds promo lists, reads results |
| **Protection officer** | Compliance or responsible-gambling officer | Works the Protect list, records what was done, releases locks, signs the evidence pack |
| **Operator admin** | Head of operations or the owner | Team, imports, settings, sees everything |
| **Viewer** | Director, auditor, board contact | Read-only: the Desk, evidence packs, audit log |
| **Platform admin** | Us | Operators, plans, rule defaults, platform audit |

One person often holds two roles at a small operator. The promo lock still applies to them: a
retention lead who is also the protection officer cannot promote to a locked player without
releasing the lock on the record, with a reason.

---

## 3. Current state

*Update this block every time a phase ships.*

- **Built:** Phase 0, Foundations (2026-12-03). The project, the database with `org_id` and the
  audit log, the clock, weeks in South African time, the promo guard, roles, the shell (rail, top
  bar, week picker, freshness line, sample ribbon, both themes), the first custom components, and
  an empty Desk read from the database. See `docs/completed/PHASE_0_COMPLETE.md`.
- **Built:** Phase 1, the sample bookmaker and the import (2026-12-03). The seeded generator with
  21 planted players and a manifest, the streaming import (column matching, validation, the PII
  guard, one transaction per file, re-import adds nothing), and the Imports screens. See
  `docs/completed/PHASE_1_COMPLETE.md`.
- **Built:** Phase 2, the player model (2026-12-03). Daily rollups per player, the estimated
  balance, the market calendar, baselines, a rebuild that touches only the days an import
  touched, and the Players screen with search by code. See `docs/completed/PHASE_2_COMPLETE.md`.
- **Built:** Phase 3, the engine (2026-12-03). Fifteen signals as pure functions, levels,
  reason lines, a versioned rule set, weekly runs that see only what was known then, quiet after
  harm, and the check against the manifest (21 of 21 planted players correct). See
  `docs/completed/PHASE_3_COMPLETE.md`, which also holds the false alarm estimate.
- **Built:** Phase 4, the Desk, the two lists and the player page (2026-12-03). The player row, the
  Desk, Keep and Protect with filters, the player page with the trace and the flags in its margin,
  owners, contacts and recorded actions, the week picker on every one of them, and what each role
  sees decided on the server. See `docs/completed/PHASE_4_COMPLETE.md`.
- **Built:** Phase 5, the lock, consent and exclusions (2026-12-03). Protect locks that outlast the
  flags, under review and release as recorded acts with a note, the lock moment, the consent ledger,
  exclusions with the late ones marked, history built by comparing players files, promo lists with
  the held-back panel, the audited export, and the test that tries every door
  (`lib/guard/doors.ts`). See `docs/completed/PHASE_5_COMPLETE.md`.
- **Built:** Phase 6, results you can believe (2026-12-03). The comparison group drawn by a hash and
  refused by the lock rule, the Results tabs on Keep and Protect, weeks pooled and on their own,
  "too few to say" under 20 players, and the Desk's last-week line reading from the same figures.
  See `docs/completed/PHASE_6_COMPLETE.md`.
- **Built:** Phase 7, the evidence pack and the audit log (2026-12-04). A four page pack for each month,
  every figure worked out from the records, generated then signed by a protection officer, frozen with
  its hash once signed, printing to four A4 pages. The audit screen with filters, search and an audited
  export. The sample licence number is SAMPLE-0000. See `docs/completed/PHASE_7_COMPLETE.md`.
- **Built:** Phase 8, the Rules screen, message drafts and plain-language filters (2026-12-04). Every signal
  with a switch and one threshold in a fixed range, a preview that writes nothing, versions with a note.
  English Keep drafts with tokens filled and the fixed safer-gambling message (helpline 0800 006 008), as a
  guarded door. Plain-language filters, off unless there is a key and an admin switches them on.
  See `docs/completed/PHASE_8_COMPLETE.md`. Its choices were confirmed by the owner on 2026-12-04, and the one
  open question (do past weeks keep their rules) is answered by frozen weeks.
- **Built:** the audit log made complete (2026-12-04). Every action writes who did it: uploads, discards,
  scoring, locks the rules place (actor "Londa"), packs opened to print, assistant questions, and every
  refusal. `tests/unit/audit.test.ts` fails when an action is added with no record.
  See `docs/completed/AUDIT_COMPLETE.md`.
- **Built:** three things to rely on (2026-12-04). The audit log is sealed entry to entry by the database
  and can be checked on `/audit`. A week is frozen once the calendar week it was built in is over. The
  player page has a timeline of everything about the player. See `docs/completed/TRUST_COMPLETE.md`.
  Six more features are placed in the roadmap: three in Phase 9, one in Phase 13, three in Phase 14.
- **Built:** before Phase 9, at the owner's request (2026-12-04). The platform owner (sample member Ayanda N)
  grants or declines what an operator cannot do alone: reopen a frozen week, re-issue a signed pack, each with
  notes and audited. The audit log stays locked for everyone. Deadlines on every Protect row (Act now 1 working
  day, Concern 3, Watch 5). Results in rand and in words about chance. Charts on the Desk, results and player
  page. The games a player plays. Downloads in PDF, Excel and CSV for the audit log, promo lists and the pack
  (PDF needs Chromium on the server: `npx playwright install chromium`). The assistant uses OpenAI for now: its key goes in
  `.env` as `OPENAI_API_KEY` (model in `OPENAI_MODEL`, default `gpt-4.1-mini`); `ANTHROPIC_API_KEY` still works. See `docs/completed/PLATFORM_AND_INSIGHTS_COMPLETE.md`.
- **Built:** Phase 9, states, small screens, print and the demo gate (2026-12-04). This completes Part A.
  The walk test opens every route for every role at three widths in both themes, with an axe sweep.
  Print gives black on white with a printed-by line. Skeletons are shaped like their screens, and the Desk
  says when data is stale. Keyboard: a skip link, and a ring that is blue the instant it shows.
  **Messages sent**, a seventh file (`sends.csv`), is checked against who was locked, excluded or without
  consent when each message went out, and the pack counts the breaches. The landing page at `/` is built
  from real screens (`scripts/landing-shots.mjs`). `docs/DEMO.md` is the seven-minute demo, followed by
  `tests/e2e/demo.spec.ts` on a laptop and a phone in both themes. See `docs/completed/PHASE_9_COMPLETE.md`
  and `docs/completed/PART_A_COMPLETE.md`. Still open: a person to follow the demo unaided. The landing
  page offers info@londaza.com (londaza.com is the domain). The owner confirmed the sent-check rules on 2026-12-04.
- **Built:** Phase 10, accounts, operators, roles (2026-12-04). Better Auth with email and password, invitations
  (seven days), resets (one hour) and the authenticator app, required of protection officers, operator admins and
  platform admins. Londa's own side is an org of its own, holding the platform owner. The platform console:
  Operators (add with a licence number, record the licence check, suspend, reinstate, reset a sign-in) and
  Integrations (AI and Resend, keys encrypted with `LONDA_SECRETS_KEY`, switched on only after a test). Team and
  Settings for an operator admin. The demo still needs no sign-in, only with sample data on, and never as a real
  person. The first platform owner: `npm run platform:owner` (info@londaza.com), which prints the link while email
  is off. Isolation was by query and review until Phase 11 added Row-Level Security. See
  `docs/completed/PHASE_10_COMPLETE.md`, whose choices (session 7 days, no trusted devices, 12 character
  passwords) the owner confirmed on 2026-12-04.
- **Built:** Phase 10A, every game (2026-12-04, asked by the owner before Phase 11). Products named (sports, horse
  racing, lucky numbers, virtual sports, slots, live casino, table games, crash and instant), grouped as betting,
  numbers and casino. Two new files: `games.csv` (the game list) and `sessions.csv` (game sessions, joined into
  sittings when the break is under 15 minutes). P9 switched on, P5 and P7 widened, and five new signals: P11 Chasing
  losses, P12 Fast play, P13 Drift to casino, P14 Losses beyond usual, P15 Time climbing. How they play on the
  player page, a Play view on its timeline, Protect by kind of game on the Desk, a kind-of-game filter on Protect,
  Keep and Players, a fifth page in the evidence pack, and what each file switches on at Imports. 30 of 30 planted
  players correct. **10A.6:** each operator chooses what it promotes on Settings (sports, horse racing and lucky
  numbers start on); a casino product or virtual sports is asked for, granted by the platform owner on Requests,
  then switched on by the operator, and can be taken back; a list for anything not promoted is refused and audited,
  and a player who plays nothing promoted is held back. **10A.7:** files import in any shape: columns matched by
  meaning and by their values, times in any layout in the operator's zone, rand or cents, the operator's own words
  for products and statuses (shown on the Match step to confirm), any separator, all remembered for next week. The
  sample reshaped as another platform's export (`npm run sample:reshape`) imports to identical figures. See
  `docs/completed/PHASE_10A_COMPLETE.md`.
- **Built:** Phase 11, isolation and scale (2026-12-05). The product connects as `londa_app`, a role that cannot
  bypass Row-Level Security, and every operator table is behind a forced policy: with no operator set there are no
  rows. The request carries its operator into every query (`db/context.ts`); scripts and jobs open a scope
  (`inOrg`, `atGate`, `asPlatform`, and `workAs` for a one-operator script). The platform owner reaches the registry
  and requests, never a player record. Checking and committing a file, the player model and the weekly lists run as
  background jobs (`pg-boss`, table `jobs`) with a progress line, one at a time for an operator, and pick themselves up
  after an interruption. A file set ten times the demo's size (50 000 players, 4.4 million rows) imports and scores in
  26 min 34 s. See `docs/completed/PHASE_11_COMPLETE.md`.
- **Built:** Phase 12, security and data handling (2026-12-05), except the two things that wait on the owner:
  hosting in a South African region and the outside security review. Every page carries a content policy with a
  one-time number (`proxy.ts`); uploads are limited by rate, size and what the file really is. `npm run backup`
  writes a sealed backup and `npm run restore:drill` restores and checks it (5.8 s for the full sample). Raw rows
  are pruned after the period the platform owner records for an operator: a report first, deletion on an operator
  admin's word. An operator's exit exports its records, deletes its data and writes a certificate; the audit log
  is kept. The breach register is under Platform. An operator can no longer change its own registration at the
  database. New platform-only tables use `londa_protect_platform_only`. See `docs/completed/PHASE_12_COMPLETE.md`
  and `docs/compliance/`.
- **Built:** Phase 12A, the platform owner's console (2026-12-05). A platform owner lands on `/platform/overview`
  (counts and dates for every operator, from `londa_platform_figures`, never a player's row). **Support access**
  (`lib/support/`) is how anyone at Londa works inside an operator: a reason, 60 minutes, the member "Londa support
  (name)", a banner, the operator's own audit log, and `refusedInSupport()` for what stays the operator's decision.
  A new action an operator admin can take must ask itself whether support may take it too. Also: People (lift a
  hold, sign out everywhere), Londa's team, Background work, corrections to an operator's details, and opening an
  operator's record is audited once a day. See `docs/completed/PHASE_12A_COMPLETE.md`.
- **Built:** Phase 14A, connectors (2026-12-05). An operator's files arrive by themselves, two ways: a **drop
  folder** on Londa's files box (`infra/files/`, a second machine holding only SFTP, keys only, one shut-in account
  for each operator) or a **fetch** from the operator's own SFTP server. The platform owner sets a connector up (or
  grants the operator's request for one); the operator's admin switches it on and sets the schedule on
  `/connectors`. A file goes in by itself only when nothing about it is new, otherwise it is held for a person on
  Imports. Files that are due and do not come, and a server that does not answer, are said once. `lib/connectors/`
  holds it; the worker's minute tick (`lib/connectors/tick.ts`) is switched off in tests by `LONDA_CONNECTORS=off`.
  The connector tests need Docker. See `docs/completed/PHASE_14A_COMPLETE.md`.
- **Built:** Phase 14B, the weekly rhythm and the lock asked from outside (2026-12-05). This completes Phase 14.
  `lib/rhythm/` is a clockwork the worker runs each minute (`LONDA_RHYTHM=off` in tests): each day's audit seal is
  written down (`audit_anchors`), last month's evidence pack is generated on the first by "Londa" and waits for a
  signature, and the **Monday email** goes to each role with counts and no player. An operator's own systems ask
  `GET /api/v1/promotable?player=` with a key its admin makes on Settings (shown once, kept as a hash); the answer
  is `promotable()`, it is a door in `lib/guard/doors.ts`, and every question is audited under "Key: name". Daily
  seals leave Londa in the Monday email and through `/api/v1/audit-seal`, and are held against the log on the Audit
  screen. See `docs/completed/PHASE_14B_COMPLETE.md`: its seven choices were confirmed by the owner on
  2026-12-05, the first being that nobody is cleared from outside while the week's lists have not been made.
- **Built:** Phase 15, plans and billing (2026-12-05). **Londa's own details** (company, VAT number, bank, days to
  pay, days a pilot runs) are typed in the console under Plans and billing, never in code. **Plans** are a table
  there: the roadmap's three figures are drafts, and one switch decides whether operators see plans at all (off).
  The **60-day pilot** is run from the operator's page: start, reminders at 14, 7 and 1 days, more time, terms.
  When it ends the operator is **read-only, never deleted**: `can()` holds back eight permissions
  (`STOPPED_WHEN_READ_ONLY` in `lib/guard/roles.ts`; a page shown with its controls off uses `holds()` and
  `components/ui/Hold.tsx`), and triggers on eleven tables refuse at the database. **Invoices** are drawn up,
  issued (numbered, both sides' details written on, never changed after), paid by EFT and recorded.
  `lib/billing/` holds it; its clockwork runs inside the weekly rhythm's tick. See
  `docs/completed/PHASE_15_COMPLETE.md`: its ten choices were confirmed by the owner on 2026-12-05.
- **Built:** Phase 13A, the pilot's tools (2026-12-05). **Phase 13 itself is open**: it needs a real operator and
  the Legal gate. Built on sample data: the admin names the **platform its files come from** and confirms **no
  personal contact detail** (Imports); the platform owner keeps a mapping as a **template** for that platform;
  **verdicts** on every Protect flag (Protect, "Judge the flags": right, noise, not sure; never changed, a new entry
  each time) and the tally by signal (Rules, "Flags judged"); what **kept** means, 7 to 30 days, agreed and recorded
  by the platform owner (`orgs.kept_days`, read through `keptDaysOf`); **message wording** in isiZulu, isiXhosa,
  Afrikaans and Sesotho typed in the console and in use only when whole and a first-language reviewer is named
  (**none is written yet: do not write translations, they come from a translator**); and **Pilots** in the console:
  nine steps, the agreement, counts taken in the operator's own scope (`pilot_figures`, the only way the platform
  reads an operator's numbers), their answers, their yes or no, and the report as a download. `lib/pilot/` holds
  it. See `docs/completed/PHASE_13A_COMPLETE.md`: its eleven choices were confirmed by the owner on 2026-12-06.
- **Waiting on the owner (said 2026-12-05):** the domain first, then the VPS, then the Resend key.
- **Hosting (owner, 2026-12-05):** a VPS in South Africa, one box, Docker Compose, Caddy in front, like the
  owner's other project. `infra/prod/` holds the image, the compose file, the scripts and the runbook
  (`infra/prod/README.md`); `npm run release` deploys a commit, `npm run backup:pull` brings backups off the box.
  Since Phase 14A the hosting is **two boxes**: the main one and the files box (`infra/files/README.md`).
  Proved in Docker on this machine only: no box exists yet. `/api/health` is what a deploy asks.
- **Sample data:** `npm run sample:generate`, then `npm run sample:import` (it also rebuilds the model and scores the weeks) (or upload the files
  in `sample-data/` at `/imports/new`).
- **Screenshots:** the browser tests write them to `screenshots/`, which is not in git.
- **Look approved:** the design preview (identity and screens) on 2026-12-03.
- **Run it:** `npm run db:up`, `npm run db:reset`, `npm run dev`. Postgres is on port 5440. `.env` needs
  `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `LONDA_SECRETS_KEY` and, for backups, `LONDA_BACKUP_KEY` (see `.env.example`). `DATABASE_URL` is the owner's
  (migrations, tests); away from this machine `DATABASE_APP_URL` must name `londa_app`. A new table with `org_id`
  needs `SELECT londa_protect('table', 'operator');` in its migration, or the isolation test fails. Then
  `npm run platform:owner` and open the printed link to be the platform owner.
- **Operator conversations held:** 0 of 5 (see `ROADMAP.md`, Validation track).
- **Legal questions answered:** 0 of 5 (see `ROADMAP.md`, Legal gate). The fifth, added 2026-12-04, asks
  whether casino-style play, lucky numbers and virtual sports may be scored and ever promoted.
- **Real player data in the system:** none, and none allowed until the Legal gate is passed.
- **Next:** a person follows `docs/DEMO.md` unaided (the last box of the Part A gate), the Legal gate
  (question 5 decides whether casino play may ever be promoted; Phase 12 added questions on keeping a departed
  operator's audit log, on whether the daily summary falls under retention, and on the breach notices) and the
  Validation track. For Phase 12: the owner chooses the hosting (`docs/compliance/HOSTING_AND_BACKUP.md`) and
  commissions the outside security review, and now buys two boxes, the second for the files box. In Part B,
  Phases 14 and 15 are built and so are Phase 13's tools: the pilot waits for a real operator.

---

## 4. Technical stack

- **Framework:** Next.js (latest stable, App Router, no `src` directory), React Server Components
  and Server Actions.
- **Language:** TypeScript, strict, `noUncheckedIndexedAccess`.
- **Styling:** Tailwind CSS v4 with all tokens in `app/globals.css` via `@theme`. No component
  library theme left at its defaults. Radix primitives for dialogs, menus and popovers.
- **Database:** Postgres with Drizzle ORM. Local Postgres in Docker from Phase 0. The product is a
  data tool, so it runs on a real database from the first day. There is no mock provider.
- **Tenancy:** shared database, `org_id` on every operator-scoped row from the first migration,
  enforced by Postgres Row-Level Security in Part B.
- **The engine:** `lib/engine/` holds pure TypeScript functions. No database imports, no network,
  no `Date.now()`. It takes rows and a clock and returns scores with reasons. This is what makes it
  testable and what lets a compliance officer trust it.
- **Imports:** streaming CSV parse (`csv-parse`), validated with Zod, staged then committed.
- **Jobs:** `pg-boss` (a queue that lives in Postgres). No Redis.
- **Auth:** Better Auth (Drizzle adapter, the two-factor plugin), email and password, TOTP 2FA required
  for protection officers, operator admins and platform admins. Accounts only by invitation. The QR
  square is drawn by Londa from `uqr`. Keys saved in the product are sealed with AES-256-GCM
  (`lib/secrets.ts`). Email goes through Resend only when switched on, and is always kept in `email_log`.
- **Documents:** the evidence pack is an HTML document with a print stylesheet first, then
  `pdf-lib` for a stored, hashed PDF in Part B.
- **Charts:** hand-written inline SVG. No chart library.
- **Tests:** Vitest for the engine and rules, Playwright for the flows.
- **Time:** one zone, `Africa/Johannesburg`, for every week, day and hour band. ISO weeks, Monday
  to Sunday. One injectable clock (`lib/clock.ts`).
- **Hosting (Part B):** a South African region. Player data does not leave the country.
- **AI:** off by default. When on, it only does two jobs (see Rule 11).
- **Language:** English in the interface. Player-facing message drafts may be in other languages
  only after a first-language reviewer has approved the template (Rule 12).
- **No em-dash, anywhere.** Not in copy, comments, docs or commit messages. Use a hyphen, a comma
  or a full stop. A unit test fails the build on a single one.

If you would rather write the engine in Python, only `lib/engine/` and the job runner change. The
rest of this plan holds.

---

## 5. Rules that do not bend

1. **The lock wins.** A player who is on the Protect list at Concern or Act now, self-excluded,
   on a cooling-off break, or under review never appears on any promotion list, export or message
   draft. This is enforced in one server-side function that every list passes through, and proven
   by a test that tries every door. If a clever feature conflicts with the lock, the lock wins.

2. **Every flag explains itself.** A score is never shown without the observed behaviour behind
   it, in plain words with real numbers and dates: "Deposited 6 times on Sat 28 Nov. Usual is 1."
   No black box. Rules are versioned, and every flag records which version raised it.

3. **A person decides.** Londa recommends. It never restricts an account, never closes one, never
   sends a message on its own, never marks a case resolved. Every action is taken by a named
   member of staff and recorded.

4. **Player codes, not people.** We do not hold names, ID numbers, phone numbers, emails or
   addresses. The operator replaces them with a player code before the file reaches us and keeps
   the key. The importer refuses any file with a column that looks like personal contact detail.

5. **Harm signals are never used to sell.** Not for targeting, not for timing an offer, not for
   "win-back" of a player who stopped because they were in trouble. No feature may read a harm
   signal and produce a marketing action. There is no control group on the Protect list: nobody is
   left without attention to measure an effect. A player who was locked or at Concern in the last
   90 days raises no Keep signal, so going quiet after harm never reads as a player to win back.

6. **Consent before contact.** A player with no recorded opt-in to marketing is not contactable.
   An opt-out is never treated as consent. The consent ledger is the source and it is checked in
   the same function as the lock.

7. **No diagnosis, no labels.** Londa never calls a player an addict or a problem gambler. The
   words are "showing risk markers" and the specific behaviour. Copy shown to staff is as careful
   as copy shown to a player.

8. **Honest numbers.** Every result shows how many players it rests on. Retention results come
   from a comparison group or they are not called results, and they compare everyone open to
   contact with that group, not only the players staff chose to reach. Small groups say "too few
   to say". Anything estimated (the balance) is labelled estimated. The data freshness line is
   always visible: "Data to Sun 29 Nov. Imported 2 days ago."

9. **Sample data says so.** Any screen running on generated data carries a "Sample data" ribbon.
   No screenshot, demo or deck presents generated results as a real operator's.

10. **Tenant isolation.** Every query is bounded by `org_id`. No query crosses operators. Platform
    admin access to an operator's data is audited and visible to that operator.

11. **AI is narrow and labelled.** It may (a) turn a plain-language question into a filter, which
    is shown to the user before it runs, and (b) draft message wording from a template and a list
    type. It never sees a player row, never scores anyone, never decides anything, and its output
    is marked "AI draft" until a person edits and approves it.

12. **Words in someone's language are checked by someone who speaks it.** No isiZulu, isiXhosa,
    Sesotho or Afrikaans template ships on a machine translation alone.

13. **Audit everything that matters.** Opening a player page, exporting a list, releasing a lock,
    changing a rule, generating a pack: each writes an audit row with who, when and why.

14. **Licensed operators only.** Onboarding records the operator's provincial licence. No licence,
    no account.

15. **The Legal gate.** No real player data enters any environment until the four attorney
    questions in `ROADMAP.md` are answered in writing and a data-processing agreement is signed.

When a "wow" idea conflicts with Rule 1, 3, 5 or 7, the rule wins every time.

---

## 6. How we work

- **One phase at a time.** I name a phase from `ROADMAP.md`. You build it, respecting every rule
  above, pulling screen detail from `DESIGN.md`.
- **Proven, not claimed.** A phase is done when its "Done when" line is demonstrated on a
  production build (`npm run build && npm run start`) with screenshots, and the tests are green.
- **When a phase ships:**
  1. Write `docs/completed/PHASE_N_COMPLETE.md` (what shipped, how it was proven).
  2. Tick the phase in `ROADMAP.md` with the date.
  3. Update section 3 of this file.
  4. Commit as `Phase N complete`.
- **Migrations** are additive, re-runnable, and land with their journal entry in the same commit.
- **Nothing default.** Every control is our own component from `components/ui/`. No browser
  default look anywhere, no raw form element outside that folder (`DESIGN.md` 6.1). The design
  preview approved on 2026-12-03 is the reference for the look.
- **Never ship a decorative control.** A switch that saves nothing, a button that only toasts, a
  chart of invented numbers: none of these. If it is not wired, it says "Not built yet".
- **Say what you could not prove.** If a step cannot be tested on this machine, write that down
  in the phase document instead of implying it passed.
- **Ask before inventing a business fact.** Prices, operator names, regulator requirements and
  thresholds presented as industry standards all come from me or from a cited source, not from
  a guess.

---

## 7. What good looks like

A protection officer opens Londa on Monday morning. In under a minute they know who needs a call
this week and why, in words they could read aloud to the board. A retention lead builds a list for
the weekend fixtures and can see, without asking anyone, which players were held back and for what
reason. At month end one click produces a document nobody has to explain.

It should feel like a well-kept ledger on a tidy desk: quiet, exact, and plainly made by people
who care what happens to the players in it.

*Londa (working name) · South Africa · Next.js · Postgres · Drizzle · Better Auth*

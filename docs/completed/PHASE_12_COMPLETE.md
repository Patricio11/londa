# Phase 12: security and data handling

Built 2026-12-05. Goal: the service is fit to hold a real operator's records: what a browser may
do with a page is limited, what can be uploaded and how fast is limited, a backup can be restored
and that has been done and timed, raw rows are not kept past the agreed period, an operator can
leave with its records and a certificate, a breach has a register and drafted notices, and the
code has been reviewed.

**Two boxes of this phase are not ticked, because they are not mine to do:** hosting in a South
African region, and the outside security review. Section 9 says exactly what is owed.

## 1. Headers

- **What a page may load** (`proxy.ts`): a Content-Security-Policy made new for every request.
  Scripts run only with that request's one-time number: nothing inline, nothing from another site,
  no `eval` in a build. No other site may frame Londa or receive one of its forms. The root layout
  became dynamic so that its one inline script (the theme, before first paint) carries the number.
- **On every answer** (`next.config.ts`): `X-Content-Type-Options: nosniff`, `X-Frame-Options:
  DENY`, `Referrer-Policy: same-origin`, `Strict-Transport-Security` (two years), a
  `Permissions-Policy` that switches off camera, microphone, location, payment and USB,
  `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy: same-origin`.
- **On every API answer:** a policy that lets it load nothing if opened on its own, and `no-store`.

## 2. Limits

- **Sign-in** limits were built in Phase 10. This phase closed three gaps the review found in them
  (section 8).
- **Upload rate** (`lib/import/limits.ts`, table `upload_attempts`): 60 files in 10 minutes for an
  operator, the demo included. The next is answered 429 with `Retry-After`. The hold is written to
  the audit log once, not once for every file turned away.
- **Upload size:** 500 MB as before, now also refused from the size the browser states, before a
  byte is read.
- **Upload type** (`lib/import/store.ts`): a file is a CSV by what is in it, not by its name. An
  Excel workbook, a zip, a PDF, a program, a picture, UTF-16 text, or anything with a zero byte is
  refused with a sentence that says what it is and what to do. Each refusal is audited.

## 3. Secrets

- Nothing secret is in the repository: every commit was searched for key shapes (one match, a
  test's made-up key), and a unit test now fails if a tracked file holds one or if `.env` is ever
  tracked. `.env`, `backups/` and `.londa/` are ignored.
- Integration keys were already sealed at rest (AES-256-GCM, Phase 10). Backups are now sealed the
  same way with a key of their own (`LONDA_BACKUP_KEY`).
- A production server with no `BETTER_AUTH_URL` now refuses to put a link in an email, instead of
  trusting the address the request claims.

## 4. Backup and the restore drill

`npm run backup` dumps the database and seals it as it is written. `npm run restore:drill` restores
the newest backup into a database of its own, checks every table's rows, every operator's audit
seals (each one worked out again), the forced policies and the migrations, times each step and
removes the drill database. Full description and the list for real hosting:
`docs/compliance/HOSTING_AND_BACKUP.md`.

**The drill, 2026-12-05, development machine, the full sample (5 000 players, 26 weeks):**
backup 746 088 rows in 48 tables to 14.6 MB sealed in 3.2 s; **restore 5.8 s**; checks 0.2 s;
whole drill 6.2 s; the restore matched the backup.

## 5. Retention

- **The period is the operator's own, agreed in its data processing agreement.** The platform
  owner records it on the operator's page, in months, with where it was agreed. Londa has no
  default: until a period is recorded nothing is pruned.
- **A report first.** The worker looks four times a day, and an operator admin can look at any
  moment (Settings, "Count again now"). Rows past the period are counted table by table, shown on
  Settings and written to the audit log. Nothing is deleted.
- **Deleted only on a named person's word.** An operator admin presses "Delete these rows" and
  writes who agreed. That is recorded, then a background job deletes table by table, each table in
  one transaction with its own count, so interrupted work is finished by running it again.
- **What is pruned:** bets, deposits, withdrawals, game sessions and bonuses, each once it is
  finished with (a bet by its settlement, a withdrawal by its completion).
- **What is never pruned:** the daily summary (the player model), the weekly lists and the work
  done on them, limit changes, messages sent, signed evidence packs and the audit log.
- **The player model is protected:** it never rebuilds a day whose raw rows are gone
  (`orgs.pruned_before`, which only moves forward).

## 6. Operator exit

One action on the operator's page, for the platform owner, on a suspended operator, with the
operator's name typed out and a reason. One background job, three steps:

1. **Export.** One zip: a CSV for each kind of record with every column Londa held, each signed
   pack as it was signed, the full audit log with its seals, a README and a manifest listing every
   file with its rows and SHA-256. Invitation tokens and Londa's own bookkeeping are left out.
2. **Delete.** Every table that carries the operator, in an order worked out from the database's
   own foreign keys, each in a transaction with its count. Uploaded files still waiting on disk.
   The sign-in (account, password, authenticator app, sessions, emails written to them) of every
   member of staff who works at no other operator.
3. **Certificate.** What was removed, table by table; what was kept and why; the export's name,
   size and SHA-256 and each file's hash. Stored as written, with its own SHA-256, and shown for
   printing.

**Kept, and said on the certificate:** the audit log (nobody can change or remove it, the platform
owner included), the operator's line in the registry marked closed, and its staff's names as the
log wrote them, with their sign-ins unlinked. A closed operator cannot be reinstated, invited to,
or signed in to.

The platform owner downloads the export to hand over (each download audited), then removes it
from Londa's disk with a note of who received it.

## 7. Breach register and drafted notices

Platform, Breach register. An entry says what happened, what information, when and how it was
found, which operators, how many people. Steps are added to it: contained, operators told,
regulator told, people told, closed. Entries are never removed and steps never changed: the
product's database role has no right to. Only the platform owner reaches the register, and the
database checks that (a platform-only policy). The entry's page drafts two notices from it:
Londa's to each bookmaker, and the one the bookmaker sends to the Information Regulator and the
people concerned. Both are marked as drafts for the attorney. `docs/compliance/BREACH_RESPONSE.md`
is the procedure, with four questions for the attorney.

## 8. The review

An internal review read every server action and route handler and found no high-severity problem
and no path across operators. Its nine findings, what was done about each, the risks accepted and
what it could not test are in `docs/compliance/SECURITY_REVIEW.md`. Eight are closed in this
phase. Also closed here: an operator can no longer change its own registration at the database
(left open in Phase 11), and the email log is now readable only by the platform owner.

## 9. Proof

- **`tests/e2e/security.spec.ts` (7 tests), production build:**
  - every header above is on the page; the number is new for each request and on every script the
    server sent; markup injected into the page with a script in it does not run; eleven screens,
    the theme script, charts and dialogs work with nothing refused;
  - a workbook renamed `.csv`, a binary file and a wrong name are refused in words and audited;
    the 61st file in ten minutes is answered 429, two refusals write one audit entry, and files
    are taken again once the window has passed;
  - as the product's own database role, an operator is refused nine changes to its own
    registration, a grant to itself and its own removal, and still may make the three changes it is
    allowed; it reads nothing of the email log or the breach register;
  - **retention:** a period below the floor is refused; the report's five counts equal the
    database's own; counting again writes nothing new; deletion needs a reason; afterwards no raw
    row before the day remains, every row inside the period is still there, six tables that must
    not be pruned are identical by md5, the audit log names who decided, a full rebuild of the
    player model leaves the old days identical, and the other operator is identical by md5;
  - **breach register:** recorded, a step added, the notices filled in; the product's role is
    refused changing a step or removing an entry; an operator's admin sees none of it;
  - **exit, on a throwaway operator** (120 players, imported through the real pipeline): refused
    until suspended and until the name is typed right; then every one of its tables is empty but
    the three kept; the audit log is longer and every seal still follows; its admin's account is
    gone and cannot sign in; the platform owner's is untouched; **the other operator is identical
    by md5 across 17 tables**; the certificate's counts equal the row counts taken before; the
    downloaded zip's SHA-256 is the one on the certificate and every file inside matches the
    manifest; a stranger is refused the download; the export is removed from disk.
- **`tests/unit/security.test.ts` (15 tests):** a sealed backup opens to what was sealed however it
  is cut up, and is refused when one byte is changed, when cut short, with the wrong key; what a
  restore is checked against; upload sniffing; the certificate escapes what people wrote; the
  content policy; no tracked file holds a key.
- **Suites, 2026-12-05:** browser tests 162 of 162 passed on a production build (32.1 minutes, one
  worker); unit tests 257 of 257 in 25 files; type check and lint clean.
- **Screenshots** in `screenshots/phase-12/`: retention report (light, dark, 360px), the
  confirmation, the breach entry (light, dark, 360px), the certificate (light, dark, 360px), the
  operator's page before and after.

## 10. Choices made on the way (the owner may change any)

1. **The shortest retention period is 3 months.** The weekly run reads eight weeks and a late file
   needs its days rebuilt. This is a technical floor, not a business figure.
2. **Raw rows are pruned, the daily summary is not.** The ROADMAP says raw rows. The summary is
   what the lists and packs are worked out from. Whether the summary also falls under the agreed
   period is a question for the attorney.
3. **Deletion waits for an operator admin.** If nobody presses, rows stay past the period. The
   platform owner sees the waiting report on the operator's page.
4. **On exit the audit log is kept**, with the registry line and staff names. This follows the
   standing rule that the audit log stays locked even for the platform owner. It holds players'
   codes (never names) in entries such as "opened a player page". Whether a departed operator's
   log may be kept, and for how long, is a question for the attorney.
5. **On exit signed packs are exported, then deleted** with everything else.
6. **An operator must be suspended before it can be made to leave.**
7. **The sample operator cannot be made to leave**, and the demo cannot delete rows past a period.
8. **Upload limit: 60 files in 10 minutes.** A weekly import is nine.
9. **The demo is refused the paid assistant.**

## 11. Not done, not proven

- **Hosting in a South African region, encrypted disks, backups on a schedule.** Nothing is
  hosted. Choosing a provider is the owner's decision. `docs/compliance/HOSTING_AND_BACKUP.md`
  lists the twelve things the hosting must meet, each to be checked there.
- **An outside security review.** Not done. The internal review is not a substitute, and lists
  what an outside one should test.
- **The restore drill on real hosting and at a real operator's size.** Done here on a laptop with
  746 088 rows.
- **Retention's four-times-a-day look** runs in the worker and is not exercised by a test. The
  same code is, through the Settings button.
- **An exit interrupted half way.** Each step is written to be run again, on the pattern Phase 11
  proved for imports, but no test kills the worker during an exit.
- **A very large exit.** The export streams and each table is deleted in one transaction. Not
  timed beyond 10 931 rows.
- **The notices' wording and the reading of the Act** are drafts. Four questions for the attorney
  are in `docs/compliance/BREACH_RESPONSE.md`.
- **No email has been sent through Resend.** The log's removal of a sent email's link is
  therefore covered by reading the code, not by a sent email.
- **The demo can still start PDF prints without limit** (accepted risk 2 in the review).

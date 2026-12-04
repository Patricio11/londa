# Phase 11 complete: isolation and scale

Shipped 2026-12-05. Goal: an operator's records are kept from every other operator by the database
itself, not only by how the queries are written; long work is done in the background with its
progress on screen, and picks itself up when it is interrupted; and a file set ten times the demo's
size imports and scores in a time that is written down.

## 1. Isolation by the database

Until now an operator's rows were kept apart by every query naming `org_id`. A query that forgot
would have crossed operators. From here it cannot.

- **A role that cannot step around the rules.** The product connects as `londa_app`
  (`DATABASE_APP_URL`). The role owns nothing, is not a superuser and cannot bypass Row-Level
  Security. The owner's address (`DATABASE_URL`) is used only to migrate, to reset a local
  database and by the tests to read the truth. The server refuses to start as a role that could
  bypass the policies (`instrumentation.ts`).
- **A forced policy on every operator table** (migration `0015_row_level_security`). 35 tables:
  every table with `org_id`, and `orgs` itself. A row is visible, and may be written, only when its
  operator is the one set for the transaction. With nothing set there are no rows.
- **The operator is carried by the request, not by each query** (`db/context.ts`, `db/client.ts`).
  Once `lib/session.ts` has worked out who is asking, every query the request makes is sent in a
  transaction that first tells the database whose work it is. A screen cannot forget to. Scripts,
  jobs and the steps before sign-in open a scope on purpose: `inOrg`, `atGate`, `asPlatform`.
- **Londa's own side reaches little, and never a player.** Platform access is not a switch. It
  names a membership, and the database checks that it is an active platform owner on Londa's own
  side before it counts. With it, the platform owner reaches eight tables: the registry
  (operators, staff, invitations), requests, and what a grant changes (a week reopened, a pack
  issued again, the audit entry in the operator's own log). Player records and everything worked
  out from them have no platform policy at all.
- **The gate.** Working out who is asking reads operators, staff and invitations before any
  operator is known. That scope is read only, on those three tables.
- **The audit log** is also taken from the role: it has no right to change or remove an entry, on
  top of the triggers that already refuse.

### What "the audited flag" means here

The ROADMAP asks that platform access work "only with the audited flag". As built: the flag is the
platform owner's own membership id, checked by the database, so every use is attributable to a
person; and each thing the platform owner does to an operator is written to that operator's audit
log by the action itself, which `tests/unit/audit.test.ts` already enforces. Reading the registry
(an operator's name, licence, staff count) is not written as an audit entry each time.

## 2. Work in the background

- **A queue in Postgres** (`pg-boss`, schema `pgboss`, no other service). The owner installs its
  tables when the database is migrated; the product uses them as its restricted role.
- **Four kinds of work** (`lib/jobs/`): checking a file, committing a file (then the player model
  and the weeks), bringing the model up to date by hand, and scoring a reopened week again. Each is
  recorded in `jobs` with who asked, and runs as that operator's work and no other's.
- **One at a time for an operator.** Two files committed together would each rebuild the same
  model, so an operator's work waits its turn. Different operators' work runs side by side.
- **Progress on screen** (`components/jobs/JobProgress.tsx`): what is being done now and how far
  ("Reading the file, 1 200 of 4 598"; "Scoring the weeks, 4 of 14"), asked again every moment.
  The page can be left: the work carries on, and the page shows the result when it ends. While a
  file is being read or written its other buttons are not offered.
- **The quick checks stay immediate.** A column not chosen is said at once, before anything is queued.
- **The worker** runs inside the server, so a small installation needs nothing else. `npm run
  worker` runs it on its own, with the server started as `LONDA_WORKER=off`.

## 3. Interrupted work picks itself up

- A file is written in one transaction: stopped part way, none of it is there.
- The player model is one transaction: stopped part way it changes nothing, and the days it had to
  take in stay marked.
- Each week is scored in its own transaction: the weeks already scored stand.
- A worker that dies stops sending its heartbeat, and the queue hands its job out again (after
  about 15 seconds). Picked up again, a file whose rows are written is not written twice, an audit
  entry already there is not written twice, and the rest is done. After three more tries the work
  is closed as failed and the screen says so.

## 4. The load test

A file set ten times the demo's size: **50 000 players, 26 weeks, 4 430 465 rows** (3 291 281 bets,
553 566 deposits, 455 226 game sessions). Imported through the same pipeline as the screens, as the
restricted role with the policies in force, on the development laptop (Postgres 17 in Docker).

| Step | Rows | Time |
|---|---|---|
| players.csv | 50 000 | 11 s |
| deposits.csv | 553 566 | 1 min 14 s |
| withdrawals.csv | 99 857 | 18 s |
| bets.csv | 3 291 281 | 9 min 26 s |
| sessions.csv | 455 226 | 1 min 11 s |
| games, bonuses, limits, sends | 30 535 | 6 s |
| **All nine files** (upload, read for shapes, check, commit) | 4 430 465 | **12 min 26 s** |
| **Player model** (2 085 540 player days, 45 100 baselines) | | **7 min 8 s** |
| **Weekly lists**, 14 weeks, first scoring | | **6 min 56 s** |
| **End to end** | | **26 min 34 s** |

Scoring the same 14 weeks again took 3 min 32 s (15 seconds a week). An operator's weekly import
is one week of new rows, not 26, so this is the whole first load of a large operator, done once.
Bets go in at about 5 800 rows a second, each file read three times (shapes, check, commit).

The screens on that data, timed by hand before and after the changes below (second load of each):

| Screen | Before | After |
|---|---|---|
| Desk | 6.4 s | 0.9 s |
| Keep | 5.1 s | 0.5 s |
| Protect | 5.9 s | 0.6 s |
| Build a list | 2.5 s | 0.2 s |
| Keep, Results | 37.6 s | 3.4 s |
| Players | 0.3 s | 0.2 s |
| Messages sent | 1.6 s | 1.3 s |

The "before" figures were taken while the weeks were being scored on the same machine, so part of
their size is that. The plans below are what was measured on their own.

What the query plans asked for, and nothing else (migration `0017_load_test`):

1. **Standing, for every list** (`lib/guard/standing.ts`): the query asked the locks table again
   for each player, 50 000 times, 1.35 seconds of a 2.2 second query on every Desk, Keep, Protect
   and list. It now reads the locks once and joins. This was a rewrite, not an index.
2. **Results** asked, for each of 16 weeks, who deposited and who bet. The plan read 33 000 pages
   to answer from 78 000 rows. A covering index (`player_days_day_cover_idx`) answers from the index
   alone: 174 ms to 18 ms a query.
3. **Counting after a large file.** That index is read alone only once the table's pages are
   marked as wholly visible, which the database gets round to in its own time. The product now
   does it straight after a change of 20 000 rows or more (`tidy` in `db/client.ts`), and its role
   is allowed to. This did not make the first scoring faster: that was tried, and the first
   scoring is slower than a repeat with or without it.

The weekly run's own two heavy queries read eight weeks of player days, or the whole history, for
every player. No index would change that, so none was added.

## 5. Proof

- **`tests/e2e/isolation.spec.ts` (9 tests), connected as `londa_app`:**
  - the role is not a superuser, cannot bypass, owns no table, and is refused when it tries to
    switch a policy off, drop one, become the owner, or change the audit log;
  - every table is either behind a forced policy or one of eight that belong to no operator, so a
    table added later without a policy fails the test;
  - with nothing set, every one of the 35 tables returns no rows, and nothing can be written;
  - operator A reads every row of its own in every table and not one of operator B's, and B none
    of A's, joins included;
  - B cannot insert into A, change or remove A's rows, or move its own rows across;
  - nine forged platform values open nothing ("on", a random id, an operator admin's id, a removed
    platform owner's id); the real one reaches its eight tables and no player record;
  - the gate reads three tables and writes nothing;
  - the platform check still works where the database owner is not a superuser;
  - the product's own client carries the operator into raw queries, the query builder and
    transactions, keeps 40 mixed queries apart on one pool, and returns an answer only once it is
    committed.
  The test was checked against itself: with one table's policy switched off it fails.
- **`tests/e2e/jobs.spec.ts` (4 tests):** a worker process is killed outright while writing rows
  (at 4 000 of 20 110), again while rebuilding the model, and while scoring the weeks (4 of 14).
  After each kill nothing is half done. The database ends identical, every row of 17 tables by
  md5, to an import nobody interrupted, with nine commits and three scorings in the audit log and
  none twice. On screen: check and commit run by the server's own worker; the progress line
  follows the work and gives way to the result or to the reason it stopped.
- **Suites, 2026-12-05, production build:** unit 242 of 242; browser 155 of 155 (29 minutes), the 142 from before with the 9 isolation and 4 job tests. No older test needed changing for the background jobs.
- **Screenshots** in `screenshots/phase-11/`: the progress line (01), in the dark theme (02), at
  360px (03), and work that stopped (04).

## 6. Choices made on the way (reversible)

1. `DATABASE_URL` stays the owner's address and `DATABASE_APP_URL` is new, so nothing that
   migrates or tests had to change. Locally the second is worked out from the first.
2. An operator may still change its own row in `orgs` at the database (the screens only let it
   change its promoted products and the assistant switch). Column-level limits are Phase 12.
3. Platform access is set for the whole of a platform owner's request, not per action.
4. Three tables that belong to no operator hold things that are still private: `integrations`
   (sealed keys), `email_log` (invitation links) and the sign-in tables. They are outside
   Row-Level Security and are guarded by role checks in the code, as before.
5. A query made outside a transaction now gets one of its own, so that its context ends with it.
   That is three extra short statements a query.
6. An operator's background work runs one piece at a time.
7. The audit entry for a committed file is now written straight after the rows, before the weeks
   are scored, so an interruption cannot lose it.

## 7. Not proven

- **A managed database.** Everything ran on local Postgres, where the owner is a superuser. The
  platform check was tested with a plain owner for its own function, but a whole deployment where
  no superuser exists has not been run. Phase 12 (hosting) must run the isolation test there.
- **Next.js internals.** The request's context is kept against Next's own per-request store
  (`work-async-storage`), which is not a public interface. If an upgrade changes it, queries fail
  closed (no rows) and the browser suite fails. It is one file to change (`db/context.ts`).
- **Load on real hardware and real data.** The times are one laptop and generated data. A real
  operator's files may be larger or shaped differently.
- **Screens at ten times the size** were timed by hand, once, not by a test.
- **A job the queue gives up on** (its worker died four times running) is closed as failed by
  code that no test exercises.
- **Two workers at once**, and a worker separate from the server under load, were not run beyond
  the tests' single worker.

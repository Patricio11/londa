# Phase 0 complete: Foundations

Shipped 2026-12-03. Goal: a correct skeleton with the rules already in it.

## What shipped

**0.1 Project**

- Next.js 16 (App Router, no `src`), React 19, TypeScript strict with `noUncheckedIndexedAccess`.
- Tailwind v4. Every token from `DESIGN.md` section 2 is in `app/globals.css`. Tailwind's own
  palette, fonts, radii and shadows are switched off, so only Londa's exist.
- Both themes. The choice is applied by a script in `<head>` before first paint. Light is default.
- The three faces are self-hosted through the `@fontsource` packages (no request to a font host).
- Nothing default (`DESIGN.md` 6.1): a base reset, the first components in `components/ui/`
  (Button, LinkButton, IconButton, TextField, Menu, Dialog, Tooltip, Mark, the states), and a lint
  rule that refuses a raw `button`, `input`, `select`, `textarea` or `dialog` outside that folder.
- Postgres 17 in Docker on port 5440, Drizzle, the first migration (`db/migrations/0000_init.sql`
  with its journal), `npm run db:reset` (refuses any database that is not local).
- Vitest and Playwright wired. `.github/workflows/ci.yml` runs typecheck, lint, unit tests, a
  database reset, the build and the browser tests.
- `tests/unit/no-em-dash.test.ts` scans every source, doc and config file.
- A git repository with a `.gitignore` that keeps `.env` out.

**0.2 The spine**

- `org_id` on every operator-scoped table: `org_members`, `imports`, `audit_log`. `orgs` is the
  table it points at.
- `audit_log` and `logAccess()`. Its first caller is the demo role switcher. Player page opens and
  exports call it when those screens exist.
- `lib/guard/promotable.ts`: the one function, pure, with all seven refusal reasons, and a rule
  that a missing record is never permission. Loading a player's standing arrives in Phase 5.
- `lib/clock.ts` is the only file that reads the time. A lint rule refuses `new Date()` and
  `Date.now()` everywhere else, and no database column defaults to `now()`.
- One time zone: `lib/week.ts` computes ISO weeks, days and hours in South African time.
- `SAMPLE_DATA=1` turns on the ribbon. It is rendered by the root layout, above the session, so
  no role can hide it. It cannot be dismissed and it prints.
- `lib/guard/roles.ts` holds Appendix F as code. The server checks it. The rail only follows.

**0.3 The shell**

- Rail (216px, collapses to 60px, remembered, icons only at 820px and below), top bar, week
  picker (the week lives in the address), freshness line (words and weight, never ochre or clay),
  sample ribbon, theme switch.
- A demo role switcher in place of sign-in, labelled "Demo role switcher", with five generated
  members of staff, one of whom holds two roles.
- The Desk, read from the database, in its empty state.
- Screens the roadmap has not reached say "Not built yet" and name their phase.

## How it was proven

All on a production build (`npm run build`, then `npm run start`), with the clock fixed at
Thu 3 Dec 2026 08:00 South African time so every run is the same.

| Check | Result |
|-------|--------|
| `npm run typecheck` | clean |
| `npm run lint` | clean |
| `npm test` | 42 tests in 8 files, all pass |
| `npm run build` | succeeds |
| `npm run test:e2e` | 7 tests, all pass |

The "Done when" line, part by part:

- **Boots in both themes with the ribbon showing.** Browser test 1 checks the ribbon text, the
  paper colour in light (`#F4F1EA`) and dark (`#141311`), and that the choice survives a reload.
  Screenshots: `screenshots/phase-0/desk-light.png`, `screenshots/phase-0/desk-dark.png`.
- **The week picker moves.** Browser test 2 goes from Week 49 to Week 48 and back, checks the
  Desk follows, and checks there is no way into a future week. Screenshot: `screenshots/phase-0/desk-week-48.png`.
- **An empty Desk renders from the database.** Browser test 3 reads the operator name that the
  seed wrote to `orgs`. Test 4 inserts an import row and sees the freshness line change to
  "Data to Sun 29 Nov · imported 2 days ago".
- **Roles.** Browser test 5 switches to the viewer, sees a rail of Desk, Evidence and Audit only,
  is refused `/imports` by the server when typing the address, and finds the switch in `audit_log`.
  Screenshots: `screenshots/phase-0/demo-role-switcher.png`, `screenshots/phase-0/desk-viewer.png`.
- **Small screens.** Browser test 7 measures no sideways scroll at 820px and 360px.
  Screenshots: `screenshots/phase-0/desk-820.png`, `screenshots/phase-0/desk-360.png`.

Unit tests cover weeks (including the turn of the year and the South African day boundary),
money and date formatting, the freshness thresholds at 8 and 15 days, every `promotable()` reason,
Appendix F, the clock, the em-dash scan, and the lint rules themselves.

## What was not proven

- **CI has not run on a server.** There is no remote repository yet. The workflow file holds the
  same steps that pass on this machine, but "CI is green" is not yet true in the literal sense.
- **Contrast was computed by hand, not by a tool.** Three hex values were changed to reach AA:
  `--ink-3` and `--ochre` in light, `--ink-3` in dark (`DESIGN.md` section 2 records each). The
  automated accessibility sweep is in Phase 9.
- **Print** has a stylesheet but no test yet. The print pass is in Phase 9.

## Decisions and things to know

- Postgres runs on port **5440** because 5432 was already in use on this machine.
- `npm test` goes through `scripts/vitest.mjs`. On Windows, a terminal opened at `c:\` (lower
  case) makes Vitest load itself twice and fail every suite. The script starts it from `C:\`.
- The top bar has **no search box yet**. Search by player code needs the players table (Phase 2),
  and a search box that finds nothing would be a decorative control.
- Keep and Protect carry **no count in the rail yet**. The counts come from runs (Phase 3).
- On a phone the Desk trays stack with Keep first. `DESIGN.md` asks for Protect first. That is
  done with the Desk proper in Phase 4.
- Staff names and the operator name are generated. The ribbon says so on every screen.

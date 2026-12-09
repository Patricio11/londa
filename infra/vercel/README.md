# The sample-data demo on Vercel and Neon

For showing Londa to a possible pilot operator before the box exists. **Sample data only.** A
pilot never runs here: Neon's database is in London, and an operator's real files go to the box
in South Africa (`infra/prod/README.md`). When the box is up, this project and its database can
be deleted and nothing else changes.

## What works, and what does not

Every screen reads as it does anywhere else, with the role switcher and the sample ribbon. The
clock is pinned to Thursday 3 December 2026, 08:00, so the figures match `docs/DEMO.md`.

Three things are different, all from one setting, `LONDA_HOSTED_DEMO=1`:

- **No file is uploaded.** Vercel takes at most about 4.5 MB in a request and keeps no disk.
  Import files says so in place of the upload area, and the upload address refuses, on the record.
  The nine sample files are already imported and Imports shows each one.
- **There is no worker.** Short background work (the player model, scoring a week) runs once the
  answer has been sent, in the same request.
- **Nothing runs by the clock:** no connector looks, no daily audit seal, no Monday email, no
  pilot reminders.

A PDF download says it is not available, as on any server with no browser installed. The
browser's own print still works.

## Setting it up

1. **The database (done once, from a developer's machine).** With the Neon owner's address as
   `DATABASE_URL` (the direct address, not the one with `-pooler`) and the product's as
   `DATABASE_APP_URL` (the same host, user `londa_app`, a long random password):
   migrate and seed, `npm run sample:generate -- --end 2026-11-29`, then
   `LONDA_FIXED_NOW=2026-12-03T08:00:00+02:00 npm run sample:import`. About eight minutes, 320 MB.
2. **Vercel.** Import the GitHub repository as a new project. Framework: Next.js, nothing else to
   change. Paste the settings (`.env.vercel` on the machine that set it up, not in git):
   `DATABASE_APP_URL`, `SAMPLE_DATA=1`, `LONDA_HOSTED_DEMO=1`, `LONDA_DB_POOL=3`,
   `LONDA_FIXED_NOW`, `BETTER_AUTH_SECRET`, `LONDA_SECRETS_KEY`, `BETTER_AUTH_URL`.
   **Never give Vercel the owner's address.** The product refuses to start as a role that can
   step around Row-Level Security.
3. Set `BETTER_AUTH_URL` to the address Vercel gives the project and redeploy.

`vercel.json` runs the functions in London, next to the database.

## To start the demo again from clean

Drop and recreate the Neon database (or its branch), then repeat step 1.

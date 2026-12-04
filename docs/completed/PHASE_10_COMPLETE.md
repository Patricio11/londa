# Phase 10 complete: accounts, operators, roles

Shipped 2026-12-04. Goal: real people sign in, each to their own operator and their own role,
and the server holds every line.

## 1. Signing in

Better Auth (1.7), on the same Postgres, with its tables in `db/schema.ts` (`users`,
`auth_sessions`, `auth_accounts`, `auth_verifications`, `two_factors`), migration `0011_auth.sql`.

- **Email and password.** Nobody signs themselves up: an account is made only by accepting an
  invitation. The password needs at least 12 characters, held by the server.
- **Verification.** The invitation link is the proof of the address: it went to that address and
  works once, so an account made from it is verified.
- **Reset.** "Forgot your password?" gives the same answer for any address. The link works once,
  for one hour. A new password signs out every other session.
- **The authenticator app (TOTP)** is required of protection officers, operator admins and
  platform admins. Until it is set up, such a person reaches only `/account/security`, whatever
  address they open. Setting it up shows a QR square (drawn by Londa from `uqr`, black on white in
  either theme), the key in text, and ten backup codes. Each later sign-in asks for a code, or a
  backup code.
- **The demo** still needs no sign-in, but only where sample data is on (`SAMPLE_DATA=1`), only
  for the sample operator, and only as its sample members, who have no sign-in. The switcher
  never reaches a real person. Without sample data, a signed-out visitor goes to `/sign-in`, and
  the landing page offers Sign in, not the demo.
- **The account menu** shows who is signed in, a switch between operators for someone who works at
  more than one, Sign-in security and Sign out.

Every step is written to the audit log of each operator the person belongs to: signed in (and
how: password, password and the app, password and a backup code), refused (wrong password, wrong
code), signed out, reset asked for, password reset, the app set up. A password alone, still
waiting for its code, is not written as a sign-in.

## 2. Operators, members, invitations

- **An operator** (`orgs`) now has a kind (an operator, or Londa's own side), a status (waiting
  for its licence check, active, suspended), country, province, licensing board, licence number,
  time zone and currency, and the licence check: when, by whom, and what was found.
- **Londa's own side** is an org of its own. The platform owner belongs there, never to an
  operator, so they read no operator's records by their role.
- **Membership:** one person, several operators, several roles at each. Removed staff keep
  their history and lose their access.
- **Invitations** go by email, work once, for seven days. A newer one to the same address replaces
  the older one. A platform admin cannot be invited into an operator.
- **The first platform owner** is invited from the command line: `npm run platform:owner`
  (info@londaza.com unless `LONDA_OWNER_EMAIL` or an address is given). It prints the link.

## 3. Team and Settings, for an operator admin

- **Team** (`/team`): the staff, their roles, whether their app is set up, and the open
  invitations. Invite someone, change roles, remove someone, withdraw an invitation. An operator
  always keeps one operator admin, and nobody removes themselves. Each is audited. In the demo,
  Team is read-only and says why.
- **Settings** (`/settings`): the operator as Londa holds it, read-only. The licence details are
  what the platform owner checked, so only the platform owner changes them.

## 4. The platform console, for the platform owner

- **Operators** (`/platform/operators`): every operator with its status and licence. **Add an
  operator** needs the licence number (Rule 14: no licence, no account) and can invite its first
  admin. A new operator waits for its licence check: its staff can join, and are then held at a
  screen that says so. **Record a licence check** says where it was found. **Suspend** stops
  everyone at the operator at once, files included, and deletes nothing; **Reinstate** lets them
  back. **Reset sign-in** removes a person's app and signs them out everywhere, with a note of how
  the platform owner knew it was them asking. Each is written to Londa's audit log and the
  operator's (Rule 10).
- **Integrations** (`/platform/integrations`), one card each:
  - **AI:** OpenAI or Anthropic, one at a time, with the model. The key is saved encrypted
    (AES-256-GCM with `LONDA_SECRETS_KEY`), shown afterwards only as its last four characters,
    and never written to the audit log. **Test** makes a real call that spends no tokens (it
    reads the model). **Switch on** is allowed only after a test has worked; a new key or
    provider switches it off again. A saved card wins over the keys in `.env`.
  - **Email, Resend:** the sender and key, a test that sends one message to the platform owner,
    and switch on. Until it is on, every email (invitations, reset links) is kept in the email
    log, shown on this page, so the platform owner can pass a link on by hand.
- **Requests to decide** (Phase 9) now lists every operator's requests only on Londa's own side.

## 5. Guards

- Every page in the app asks the session first: signed out, waiting for the app, no operator,
  operator waiting for its licence check, operator suspended. Each has its own screen.
- Every server action and file route checks the role again on the server, as before. Platform
  permissions (operators, integrations, Londa's audit log) work only on Londa's own side
  (`canHere` in `lib/guard/roles.ts`).
- One operator's staff see nothing of another's. Every query by an id from an address or a form is
  bounded by the session's operator; a review of every such lookup and every join on a player
  code found no gap. An id that is not a record id is answered as "not here", not sent to the
  database (`lib/ids.ts`).

## 6. Found and fixed on the way

- **A wrong password emptied the email field.** React clears a form after an action given as
  its `action`. Every sign-in form now sends from `onSubmit` (`lib/send-form.ts`) and keeps what
  was typed.
- **A password still waiting for its code was logged as a sign-in.** Better Auth runs Londa's
  hook before its two-factor plugin turns the answer into "now the code". The hook now asks what
  the plugin asks: an account with the app on, signing in with a password.
- **The demo's platform owner** could have read the sample operator's audit log through the new
  platform permissions. They work only on Londa's own side now.
- **"Not built yet" at the wrong address.** `/platform`, `/operators` and `/integrations` would have
  said a built screen was not built. The placeholder now answers only at a screen's own address.
- **Controls that looked like text:** Reset sign-in, Remove, Withdraw and Sign out are buttons
  with a border now. The platform owner's phone tab says "Requests", not "Requests t…".

## 7. Sign-in limits (added on 2026-12-04, after the phase was committed)

Checking the limits found a hole: Better Auth's own limits apply only to requests that reach
`/api/auth` over HTTP. Londa's forms call it from server actions, which those limits never see. So
a password could have been guessed without end. Now:

- **Wrong passwords:** five for one address within 15 minutes hold that address for 15 minutes,
  even from the right password. Twenty from one network address hold that network address. A
  right password starts the count again. Kept in Postgres (`sign_in_attempts`, migration 0012),
  so the limits hold across servers and restarts, and run on real time, not the pinned clock.
- **Forgotten-password links:** three an hour for one address, ten from one network address. The
  hold applies to any address alike, so it says nothing about which have accounts.
- **The code:** five wrong codes in a row hold the code for 15 minutes (Better Auth's own lock,
  tightened from ten).
- **The side door is shut.** `/api/auth` now answers only the two links Londa's emails carry
  (the reset link and email verification). Signing in through it directly gives 404.
- **Each hold is written to the audit log**, with which limit held it.

Proven by `tests/unit/limits.test.ts` (6: the counts, the end of a hold, a right password
starting again) and by the twelfth browser test in `accounts.spec.ts`, which guesses at each
limit on the production build and reads the audit log. The authenticator's square now has four
cells of white around it, as the QR standard asks.

## Proof

On the production build (`npm run build`, then the tests' own `next start`), 2026-12-04:

- `npm test`: 184 unit tests pass. `tests/unit/audit.test.ts` reads every new server action and
  fails on one that writes nothing; the eight that record through Better Auth or the invitation
  code are listed there with why. `npm run lint` and `tsc` are clean.
- `tests/e2e/accounts.spec.ts` (11), new:
  1. The platform owner joins by invitation, is held until the app is set up, and lands on
     Requests to decide. Too short a password is refused by the server.
  2. A wrong password and a wrong code are refused and written down; the right code signs in. A
     password alone is not a sign-in.
  3. The owner adds Second Bookmaker (no licence number is refused); its admin joins and waits
     for the licence check, then gets in. Both audit logs show it.
  4. The admin invites a retention lead, a protection officer and a viewer. **Each role signs in
     to its own view.**
  5. **A retention lead is refused a lock release by the server**, from a page that still showed
     the button (the role was taken away while the dialog was open).
  6. **Second Bookmaker's staff see none of the sample operator's data:** a player code, an
     import, a promo list and its export, the audit log, exclusions, the evidence pack.
  7. A reset link changes the password and signs out every other session.
  8. Suspending stops the operator's staff at once, files included; reinstating lets them back.
  9. An AI key is kept encrypted, never shown or logged, and switched on only after a test.
  10. The demo needs no sign-in, its switcher reaches no real person, and its platform owner has
      no console.
  11. The new screens hold at 1280px, 820px and 360px with no sideways scroll, and in the dark
      theme (screenshots viewed).
- `npx playwright test`: all 124 pass in one run (15.9 minutes). The first full run found four
  failures, all fixed: two shell tests that used Team as the screen not yet built, and the
  trust tests, whose sample import outran the 30 second setup limit (now three minutes, as the
  other specs that import have). Changed: the demo account menu, the landing page, the audit
  counts and the platform owner's requests.
- Screenshots: `screenshots/accounts/`, light and dark, laptop and phone.

## Choices made here, confirmed by the owner on 2026-12-04

These were chosen so the phase could be built. The owner confirmed them all. Each is one line to change:

- **A session lasts 7 days** (Better Auth's default), renewed each day it is used.
- **No "trust this device".** Every sign-in asks for the code.
- **An invitation lasts 7 days**, and a reset link one hour.
- **A password needs at least 12 characters.** No other rule on what it contains.
- **An integration is switched on only after a test has worked.**
- **Settings is read-only** for an operator admin. The licence details change only through the
  platform owner.
- **Country, time zone and currency** are stored on each operator (ZA, Africa/Johannesburg, ZAR)
  so a second country needs no new columns. Every week, day and amount is still worked out for
  South Africa only.
- **The first platform owner is info@londaza.com**, as asked.

## What could not be proven

- **A real email.** Resend was never called: no key was used. Every email in the tests was kept
  in the email log, and links were read from there. The Test button's real call to Resend has
  not run.
- **A real AI test** from the Integrations card. The tests use the stand-in; the OpenAI and
  Anthropic calls that read the model were not made from the card.
- **Sign-in limits behind a real proxy.** The limit by network address reads the address the proxy
  in front of Londa names (`X-Forwarded-For`). The test sends that header itself. In production the
  proxy must set it and drop any the visitor sends, or the limit by network address can be dodged.
  The limit by email address does not depend on it. Hosting is Phase 12.
- **A real authenticator app.** Codes were worked out in the test as an app would. No phone
  scanned the QR square. It was seen in the dark theme, black on white (screenshot 15).
- **Row-Level Security.** Isolation rests on every query naming the operator, checked by test and
  by review. The database itself does not yet refuse: that is Phase 11.
- **Without sample data.** The tests run with `SAMPLE_DATA=1`. The signed-out redirect to
  `/sign-in` and the landing page's Sign in are in the code, but no browser test ran with sample
  data off.

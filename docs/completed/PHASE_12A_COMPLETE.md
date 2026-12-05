# Phase 12A: the platform owner's console

Built 2026-12-05, asked for by the owner: "build all the platform owner portal with all
functionalities: impersonate an org in case we need to fix or set something up, manage everything
and see all stats across the platform." Before this the console had Operators, Requests,
Integrations and the breach register.

## 1. Overview (`/platform/overview`, where a platform owner now lands)

- **Waiting for you:** licence checks, requests, open breaches, background work that failed, emails
  that failed or were kept because the email service is off, operators with rows past their agreed
  period, and any support access open now. Each line links to where it is dealt with.
- **The platform in figures:** operators by status, staff and sign-ins, players held and raw rows,
  sign-ins and files imported in the last 30 days.
- **What each operator holds:** players, raw rows, last import, newest week, and the sizes of that
  week's Keep and Protect lists and how many players are locked.
- **How each operator uses Londa** (last 30 days, from its audit log): sign-ins and the last one,
  files imported, player pages opened, lists exported, packs signed, work that failed.

**Counts and dates only.** Player records still have no platform policy. The counts of an
operator's own tables come from one database function, `londa_platform_figures`, which answers
with numbers, never a row, and only when the caller is a platform owner (the same check the
policies use). It reads each operator's tables as that operator, one at a time, so it also works
where the database's owner is bound by the policies.

## 2. Support access (the owner's "impersonate")

The platform owner reads no operator's records by role, and that has not changed. To fix or set
something up they **open support access** from the operator's page:

- **A reason is required**, and it lasts **60 minutes**. Then it must be opened again, with a
  reason again. A platform owner is inside one operator at a time.
- Inside, they are the operator's **"Londa support (their name)"** member with an operator admin's
  screens. Everything they do is in the operator's own audit log under that name.
- **A banner on every screen** says whose operator it is, why, and when it ends, with the one
  button that ends it. It cannot be dismissed.
- **The operator sees every visit:** in its audit log (opened, ended) and on its Settings, under
  "Londa support access", with who, when and why.
- **What stays the operator's own decision is refused and written down:** changing its team,
  deciding that rows past the period are deleted, asking or withdrawing a request to the platform
  owner, and exporting a promo list. Those controls are not shown during support. Signing a pack
  and releasing a lock were never an admin's.
- The support member is never listed as staff, counted as an admin, or offered as an owner of work.
- **At the database:** only a platform owner can open support access, and only for themself; once
  written it can only be ended, once. An operator cannot make one up or rewrite why someone came in.
- It works for an operator that is waiting or suspended (to set up, or to look), not one that left.

## 3. Looking is on the record (the owner's answer to question 7)

Opening an operator's record in the console writes "Opened an operator's record" to that
operator's audit log and to Londa's: once a day for each person and operator. The list of
operators writes nothing.

## 4. Operators

- **Correct the details** (name, province, board, licence number), with what was wrong and how it
  is known. Written to both audit logs with the old and new values. When the licence number or the
  board changes, the screen asks for a new licence check; the old check is not erased.

## 5. People (`/platform/people`)

Everyone with a sign-in, at every operator and on Londa's side: where they are staff and in which
roles, whether the authenticator app is on, how many sessions they have and when last seen.
Searchable by name or email. Staff, never players.

- **Lift a hold.** Five wrong passwords hold an address for 15 minutes, whoever typed them
  (accepted risk 1 of the Phase 12 review). The platform owner can now lift it, with how they know
  it is the person asking. The wrong tries stay on record and stop counting.
- **Sign out everywhere**, for a lost or shared computer.
- **Reset the sign-in** of another platform owner (an operator's staff are reset from the
  operator's page, as before).

Each is written to Londa's audit log and to every operator the person is staff at.

## 6. Londa's team (`/platform/team`)

Invite another platform owner, withdraw an invitation, remove one (they are signed out everywhere).
Nobody removes themself or resets their own sign-in.

## 7. Background work (`/platform/work`)

Every operator's long work: waiting, under way, failed (with the sentence the operator was
shown) and done, for the last 14 days. Read only: work is run again by the operator from the
screen that started it, or by the platform owner on support access. It comes from
`londa_platform_work`, which gives what the work is and how it ended, never what it was given.

## 8. Proof

- **`tests/e2e/console.spec.ts` (8 tests), production build:**
  - the overview's players, raw rows, Keep, Protect and locked equal the database's own counts; no
    player code of the sample is anywhere in the page the server sent; as the product's own role,
    the figures are refused to an operator and to nobody, answered to a platform owner, and asking
    leaves the caller still unable to read a player;
  - opening an operator twice writes one entry on each side; the list writes none;
  - a correction is refused without a reason and when nothing changed, then recorded on both sides
    with the old and new name;
  - support access: refused without a reason; the banner; the operator's rail and none of the
    platform's; a player page opened is in the operator's log as "Londa support (Pat Owner)"; the
    team page shows no controls and does not list the support member; a promo list export is
    answered 403 and written down; Settings shows the visit; the database refuses an operator
    opening one, rewriting its reason or extending it, and shows another operator nothing; ending
    returns to Londa's side and is written on both sides;
  - support access that has run out is over at the next request; opening a new one closes the old;
    the operator's own admin sees the visit on Settings;
  - a held sign-in shows as held, is lifted, and the person signs in; the five tries are still on
    record; someone signed out everywhere is at the door in both browsers;
  - a second platform owner is invited, joins, cannot remove themself, and is removed by the first;
  - background work lists; every new screen in light, dark and at 360px without sideways scroll.
- **`tests/e2e/isolation.spec.ts`:** `support_sessions` is behind a forced policy with the others.
- **Suites, 2026-12-05:** browser tests 170 of 170 on a production build: 157 passed in the whole
  run (26.8 minutes); two tests still expected the platform owner to land on Requests and `/platform`
  to be no address, which stopped 11 behind them; with those two expectations updated, their two
  files were run again and all 21 passed. Unit tests 257 of 257; type check and lint clean.
- **Screenshots** in `screenshots/phase-12a/`.

## 9. Choices made on the way (the owner may change any)

1. **Support access needs no permission from the operator.** It needs a reason, lasts an hour, and
   the operator sees it. An operator switch ("Londa may come in only when we say so") is not built:
   say if it should be. Whether the data processing agreement must mention support access is a
   question for the attorney.
2. **60 minutes**, a technical choice, in `lib/support/support.ts`.
3. **Inside, support has an operator admin's reach**, which includes players and Protect reasons.
   A look-only kind of support access is not built.
4. **A platform owner now lands on the overview**, not on Requests.
5. **Failed work cannot be run again from Londa's side**, only seen.

## 10. Not built, not proven

- **Plans and billing** (ROADMAP, Part B): prices are a business fact not yet decided.
- **A notice to every operator** (planned downtime, a change): not built.
- **The refusals of team changes, retention deletion and requests during support** are in the
  server actions, but their controls are hidden, so the browser test proves only the export refusal
  end to end. The others are covered by reading the code.
- **Signing out during support access** leaves it open until its hour ends: signing in again
  within the hour returns to it, with the banner.
- **The figures at scale:** raw rows are counted exactly, per operator, on each visit. Fine at 300
  and 5 000 players; not timed at 50 000.

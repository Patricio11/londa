# Phase 15: plans and billing

Built 2026-12-05, after the owner agreed the read-only default and said: Londa's details must be
in the platform's configuration, the plans are built but not shown yet, and the 60-day pilot is
run entirely from the platform console.

## 1. Londa's own details (Plans and billing, "Londa's details")

Nothing about Londa the company is written in the code. The platform owner types it in:

- the company name, registration number, address, email for accounts and phone;
- the bank, account holder, account number, branch code and account type;
- the VAT number, when there is one;
- how many days a pilot runs (starts at 60), how many days an operator has to pay, and the VAT
  percentage (starts at 15).

Until the needed ones are filled in no invoice can be issued, and the console says which are
missing. With no VAT number, invoices carry no VAT and are headed "Invoice". With one, they are
headed "Tax invoice" and VAT is added.

## 2. Plans, hidden until you say

- A table the platform owner edits: a name, a range of active players, a price a month before VAT,
  and whether it is a draft, live or retired.
- The roadmap's three starting figures are there **as drafts**. A draft is never shown to anyone
  and never goes on an invoice.
- **One switch decides whether operators see plans at all. It is off.** While it is off no
  operator sees a plan or a price anywhere in Londa. A test reads the operator's Billing screen
  for the plan names and prices and finds none.
- Live plans may not overlap or leave a gap. The console refuses and says where.
- Changing a plan changes nothing an operator pays: each operator pays what was agreed with it.

## 3. The pilot, run from the operator's page

On an operator's page in the console there is a "Pilot and billing" section.

- **Start the pilot:** a first day and a number of days (60 unless you type another). Free.
- **Reminders:** 14, 7 and 1 days before it ends the operator's admins get an email, and so do
  you. Each is written once.
- **In its last 14 days** the operator's admins see a line on every screen with the date.
- **Change the last day** at any time, later or sooner, with a reason.
- **When it ends** Londa makes the operator read-only by itself, tells its admins and you, and
  writes it in both audit logs.
- **Give the pilot more time** after it has ended: the operator works in full again at once.
- **Agree terms:** a plan (or a price of its own), a discount in percent with a last month, and
  a setup fee. The pilot ends and the operator is paying.
- **Make read-only** and **Let it work in full again**, by hand, with a reason the operator's
  staff read on every screen.

The billing overview has a "Waiting for you" list: Londa's details not complete, a pilot ending
within 14 days, a read-only operator, a paying operator with no invoice for the month, a draft
not issued, an invoice past its last day to pay.

## 4. Read-only, never deletion

What a read-only operator's staff can do:

- sign in and read every screen their roles gave them, with a banner that says why;
- download: the evidence packs, the audit log;
- sign an evidence pack that is already there;
- ask the platform owner something on Requests;
- and their own systems are still answered when they ask whether a player may be promoted to.

What they cannot do: import a file, build or export a promo list, record work on Keep or
Protect, place or release a lock, change rules, team, settings, connectors or keys.

It is held in two places:

- **The screens.** `can()` in `lib/guard/roles.ts` answers no for eight permissions while the
  operator is read-only. Settings, Team, Rules, Connectors, Imports and Promo lists are still
  shown, with every control switched off.
- **The database.** Triggers on eleven tables refuse a new import, scoring run, connector file,
  key, promo list, send, action, contact, assignment, lock or rule set for a read-only operator,
  whatever a screen does. The test asks each one as the product's own database role.

Nothing is deleted by any of this. The test counts players, bets, imports, runs, locks, flags,
packs and lists before and after: the same.

Only the platform owner changes where an operator stands. From an operator's own scope the
database gives it nothing to update. The one automatic change, a pilot that ends becoming
read-only, is a function of the database that can do that and nothing else.

## 5. Active players

A player is active in a month when they placed a bet in the 30 days to its end. Londa counts each
month once it has ended, in the operator's own scope, and keeps the number. The console shows the
average of the newest three months and which live plan that is. The platform owner sees the
count and never a player: the test checks the owner's scope reads the count and no bet.

A month is counted again once a day for ten days after it ends, for files that arrive late.

## 6. Invoices, by EFT

- **Draw up** an invoice on the operator's page, for a month. The lines come from the terms: the
  setup fee on the operator's first invoice, the month, and the discount while it lasts. Or
  start with no lines for something else.
- **A draft** can be changed line by line, or thrown away. The operator does not see it: the
  database leaves drafts out of what an operator reads.
- **Issue it:** it takes the next number (INV-000001, from one sequence), the last day to pay
  follows your days to pay, and both sides' details are written onto it as they are that day.
  The operator's admins and its accounts address are told by email.
- **After that it is never changed.** The database refuses a change to an issued invoice even
  from the platform owner's own scope. It can be marked paid, or made void with a reason. A
  void invoice keeps its number, which is not used again.
- **Record the payment** with the day and what the bank statement showed. A payment recorded by
  mistake can be taken back, on the record.
- **The operator's admin** has a Billing screen: where they stand, their invoices, and each
  invoice with the bank details and the reference to use, to print or save as a PDF.
- One invoice a month for each operator: a second for the same month is refused.
- An operator that leaves Londa keeps its invoices on Londa's side. They are Londa's accounts.

## 7. Every action is audited

Londa's details saved (which fields, never the values), a plan added or changed, plans shown or
hidden, a pilot started, moved, reminded and ended, terms agreed, read-only and restored, who is
invoiced, an invoice drawn up, changed, thrown away, issued, paid, taken back, void, and opened by
the operator. What touches an operator is in the operator's own log as well as Londa's. What the
clockwork does is under the name "Londa".

## 8. Proof

- `tests/e2e/billing.spec.ts`, six tests on the production build, all passing: Londa's details
  filled in; plans made live with a gap refused; an operator's Billing screen with no plan or
  price; a pilot of 60 days started; the three reminders, each once; the end of the pilot and
  read-only across eighteen screens, the audit log downloaded, every control off, the upload
  address refusing, the outside lock still answering, the database refusing on eleven tables,
  nothing deleted; more time given; terms agreed; an invoice drawn up, changed, issued with VAT,
  read by the operator, paid, taken back, late, paid again; a second one made void; the plans
  shown and hidden; read-only by hand and restored.
- `tests/unit/billing.test.ts`: the sums of an invoice to the cent, the days of a pilot and its
  reminders, which plan a count falls in, gaps and overlaps, and what read-only takes away and
  leaves.
- Screenshots in `screenshots/phase-15/`, light, dark and at 360 px.
- The whole browser suite on the production build: 158 passed, 5 failed and 28 did not run behind
  them. All five were tests' own lists that did not yet name the new screens and tables (the rail,
  the tables that belong to no operator, the clockwork's counts). The lists were brought up to
  date and the five files run again: all pass. The exit test that failed in Phase 14B's run
  passed here. The suite was not run a second time from end to end.
- Unit tests: 312 pass. One sample test failed once in one run and passed alone and on the next
  run.
- This test found one fault while it was being written, now fixed: the setup fee was charged a
  second time when its line had been reworded on the first invoice.

## 9. Choices made here, for the owner to confirm

1. **Signing an evidence pack stays possible when read-only.** A pack is the record of months the
   operator did use Londa, and Londa reminds of an unsigned pack every Monday.
2. **Reminders at 14, 7 and 1 days** before a pilot ends.
3. **A late invoice does nothing by itself.** It shows as late to you and to the operator. Only
   you make an operator read-only for it.
4. **The setup fee goes on the operator's first invoice.** If that invoice is made void, the fee
   is on the next one drawn up.
5. **Invoice numbers are INV-000001 and up.** A number is never reused.
6. **Who is invoiced is typed by you** on the operator's page, not by the operator.
7. **The Monday email is not written to a read-only operator.** The daily audit seal and the
   reminder of an unsigned pack carry on.
8. **Letting a read-only operator with no terms work in full again** leaves it with no pilot and
   no end date. The console says so before you do it, and offers more pilot time instead.
9. **A read-only operator cannot revoke a key or remove someone from its team.** You can reset a
   sign-in from the console. Say if those two should stay open.
10. **You choose the month an invoice is for** each time. Londa does not decide whether you bill
    ahead or behind.

## 10. Not proven, and not built

- **No email has gone through Resend.** The reminders and invoice notices were written and kept.
- **The worker's own minute tick** is not exercised by a test. The tests call the same function
  with a chosen time.
- **A pilot ending by the passing of real time.** The server's clock is pinned in tests, so the
  test moves the pilot's end to before it.
- **A printed invoice.** The button opens the browser's own print sheet. The page hides its
  controls for print, and no test looks at the paper.
- **Whether the invoice meets every requirement of a South African tax invoice.** It carries both
  names, addresses and VAT numbers, a number, a date, the lines, the VAT and the total. Ask the
  accountant before the first real one goes out.
- **Invoice numbers can skip one** if the database fails at the very moment of issuing. None is
  ever used twice.
- **Not built:** card payments (the roadmap says invoice and EFT first), invoices drawn up by
  themselves each month (you press the button; the overview tells you when one is missing),
  statements, credit notes, and a PDF made by the server.
- **The prices are not decided.** The three plans are the roadmap's starting figures, as drafts.

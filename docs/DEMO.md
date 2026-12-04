# The Londa demo: seven minutes, from the Desk to a signed pack

For anyone showing Londa or trying it for the first time. You need no account: the demo has a
role switcher instead of sign-in. Everything in it is a sample bookmaker. **None of the players
are real**, and every screen says so in the black ribbon at the top.

The figures below are what the sample shows on Thursday 3 December 2026 at 08:00. Start it
that way (section 8) and your screens will match.

---

## 1. Open it (0:00 to 0:30)

Open the address you were given. The landing page says what Londa does in one line, with real
screens from the sample underneath.

Press **Open the demo**. You land on the **Desk** as **Lerato P, Operator admin**.

> On a phone, the menu is the bar along the bottom: Desk, Keep, Protect and Players, and
> **More** for everything else. On a laptop it is the rail on the left.

## 2. The Desk (0:30 to 1:30)

The Desk is Week 49 at a glance: **270** players to keep, **11** to protect, **55** locked,
**0 of 111** open to contact contacted, **5** overdue.

Read the two trays side by side:

- **Keep** (ochre marks): players whose usual pattern has broken. Each row starts with a
  sentence about what the player did, such as "Has not bet for 14 days. Usually bets every day."
- **Protect** (clay marks): players showing risk markers. Each has a deadline: Act now within
  1 working day, Concern within 3, Watch within 5. "Overdue by 1 working day" is in clay.

The more marks in the margin, the higher the level. A green **Locked** tag means the player is
held back from every promotion.

## 3. Protect: one player, one action (1:30 to 3:00)

Change who you are: press the name at the top right (**LP**) and choose **Thandi M, Protection
officer**.

Go to **Protect**. Open the first player (**P-11630**: "Cancelled 2 withdrawals in the last 14
days"). The player page shows:

- the reasons for this week, each with the rule that fired;
- the lock, and why;
- the trace: every deposit, bet and withdrawal, newest first;
- the deposits per week against the player's own usual range, and the games they play.

Press **Record action**. Choose **Checked in by phone**, write a short note (no names or numbers),
and press **Save the action**. It appears in the action log with your name and the time, and it
cannot be edited, only followed by another entry.

## 4. Keep: a contact and a promo list (3:00 to 4:30)

Switch to **Sipho D, Retention lead**. Go to **Keep**.

Find a player with **Mark contacted** (most say "No marketing consent" instead: Londa will not
let you record a contact the player did not agree to). Press it, choose **WhatsApp**, write the
offer, and **Save**. The row now says "Contacted by WhatsApp".

Go to **Promo lists** (on a phone, it is in the bottom bar for this role) and press **Build a
list**. Look at the **Held back** panel: everyone on Protect at Concern, self-excluded, on a
break, or without marketing consent is kept off, with a count for each. There is no control that
puts them back. Name the list and press **Save**.

## 5. Messages sent (4:30 to 5:15)

Switch back to **Thandi M**. Open **Messages sent** (on a phone: **More**).

Londa sends nothing. This screen reads the file of what the bookmaker's own sending tool sent:
**2 272** messages, of which **7** reached a player who was held back when it went out. Each row
says why: locked for harm, asked to self-exclude, or no marketing opt-in on record. One was
sent three minutes before the player opted in.

## 6. The evidence pack (5:15 to 6:30)

Open **Evidence** and choose **November 2026**. Press **Generate the pack**. Read the first
page: players flagged by level each week, then on the next pages the time from flag to first
action against the deadlines, self-exclusions, promotions withheld by the lock (with the
messages-sent count at the end), the rules in force and the files imported.

Press **Sign the pack**, read what signing means, and confirm. The pack now says "Signed by
Thandi M" with its SHA-256 hash. A signed pack never changes. Records imported later do not
alter it.

## 7. The audit log (6:30 to 7:00)

Open **Audit**. Every step you just took is there, newest first, with who did it: the action
recorded, the contact, the list saved, the pack generated and signed, and each time you changed
role. Nobody can edit or delete an entry, the platform owner included.

That is the whole loop: this week's files in, two lists worked, the promotions kept safe, and
the month's evidence signed.

---

## 8. Starting the demo yourself

With Docker and Node installed, from the project folder:

```bash
npm install
npm run db:up
npm run db:reset
npm run sample:generate -- --end 2026-11-29
LONDA_FIXED_NOW=2026-12-03T08:00:00+02:00 npm run sample:import
npm run build
LONDA_FIXED_NOW=2026-12-03T08:00:00+02:00 SAMPLE_DATA=1 npm run start
```

Then open <http://localhost:3000>. Without `LONDA_FIXED_NOW` the clock is today's, the data will
be weeks old, and the Desk will say the lists are out of date: that is the stale state working,
not a fault.

To run the demo again from the start, repeat `npm run db:reset` and the import. A signed pack
cannot be signed twice.

## What can go wrong

| You see | Why | Do this |
|---|---|---|
| "The lists are out of date" on the Desk | The clock is not pinned, so the data is old | Start with `LONDA_FIXED_NOW` as above |
| "No file of messages sent has been imported" | The sample was imported without its seventh file | Run `npm run sample:generate` again, then the import |
| No **Generate the pack** button | The November pack is already signed | Reset and import again |
| "... is not part of your role" | The role you chose does not do this | Switch role at the top right |

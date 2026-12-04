# Phase 9 complete: states, small screens, print, the sent-campaign check, the demo gate

Shipped 2026-12-04. Goal: a stranger can walk the whole product with nothing broken.

Four items of this phase shipped early and are written up in
`docs/completed/PLATFORM_AND_INSIGHTS_COMPLETE.md`: deadlines on Protect, results that say whether
they are chance, charts, games and downloads, and requests to the platform owner.

## 1. The walk: every screen, every role, three widths, two themes

`tests/e2e/walk.spec.ts` signs in as each of the six sample members and opens every route (31 of
them, with a saved list, a generated pack, a pending request and a frozen week in place). Each
route is opened in the light and the dark theme, and each is held at 1280px, 820px and 360px.
The test fails on:

- a server error;
- a console or page error;
- sideways scroll at any width;
- words only a bug writes ("undefined", "NaN", "Invalid Date");
- for the two roles that see the most, any WCAG 2.2 AA violation `@axe-core/playwright` finds.

What the sweep found, and what was fixed:

- The account menu's accessible name did not contain its visible text. It now takes its name
  from what it shows, with the role and "change who you are" for screen readers.
- The deposits chart on the player page hid focusable bars from screen readers. Each bar is now
  an image with its week and amount.
- The bars in a ranked chart carried a label on an element that may not have one. They are
  images now.

## 2. Small screens and the row that squeezed

The print pass found the Protect and Keep rows breaking when the list was a little over 720px
wide: the row went to one line, the fixed-width parts took the room, and the reason shrank to a
word a line. The deadline now sits under the reason line, and the row goes to one line only
from 960px. Checked at 720, 1000 and 1280px.

## 3. Print

Printing any screen gives black on white, whatever the theme:

- A line at the top: the operator, who printed it, their role, and when.
- The page title, the week and the data date stay. The rail, tab bar, search, account menu,
  filters, tabs, buttons, download menus and pagers do not print.
- The margin marks and lock tags print in their light-theme colours.
- A row's owner prints as their initials.
- The sample ribbon prints.

Checked on the player page, Keep, Protect, the Desk, a promo list and the audit log, printed
from the dark theme. The evidence pack already printed to four A4 pages and still does, with
its new paragraph.

## 4. States

- **Loading:** a skeleton shaped like the screen. The Desk has its own; the player page, the pack
  and the list screens each have theirs (`components/ui/Skeletons.tsx`).
- **Empty:** `tests/e2e/states.spec.ts` opens 22 routes on an operator with nothing imported.
  Each says what will appear and how, with no error and nothing a bug would write.
- **Stale:** with the data more than 15 days old, the freshness line says "Lists are out of date"
  on every screen. The Desk now says it in words, as DESIGN.md asks: the date of the newest data,
  that the players are as they stood then, that no promotional list is exported on data that
  old, and a button to import (for those who may). The export itself was already refused.
- **Blocked:** named in place, as before (role, lock, consent, stale data, frozen week).
- **Read-only:** a viewer walks the Desk, Messages sent, Evidence, a pack, the audit log and a
  Protect player. No action is offered, and no control is shown disabled.
- **Error:** unchanged. "This screen could not be loaded. Nothing was changed or saved."

## 5. Keyboard

`tests/e2e/keyboard.spec.ts`:

- The first Tab on any screen is a new **Skip to the screen** link, which takes focus past the
  rail and the top bar.
- A protection officer tabs to the first Record action. Every stop on the way shows the ink-blue
  ring.
- The dialog opens on Enter. Twenty Tabs and a Shift+Tab never leave it, and Escape gives focus
  back to the button.
- The account menu opens, moves and closes from the keyboard, and gives focus back.
- In the dark theme too.

The pass found a real fault. The ring faded in over 120ms from the text colour, because
`:focus { outline: none }` reset its colour and the colour transition animated it back. On the
primary button it began almost white, so for that moment there was no ring. The ring's colour
is now set on everything, so it is blue the instant it shows, and the test checks the colour.

## 6. The sent-campaign check

Londa sends nothing. The operator's own tool does. A **seventh file**, Messages sent, holds:

| Field | Required | Values |
|---|---|---|
| `send_id` | yes | the tool's message id |
| `player_code` | yes | |
| `sent_at` | yes | ISO 8601 with offset |
| `channel` | yes | sms, whatsapp, email, app, push, other |
| `campaign` | yes | |
| `purpose` | no | marketing or service. Empty is read as marketing |

It goes through the same import as the other six (matching, validation, the personal-detail
guard, one transaction, re-import adds nothing, audited). It does not move the freshness line or
score the weeks again.

**The check** (`lib/sends/check.ts`) reads every message against how the player stood **at the
moment it was sent**:

- **Locked:** a Protect lock holds from the Monday its list was for; an under-review lock from
  when it was placed. Either holds until released.
- **Self-excluded:** from the moment the player asked, not when it was applied, until it ends.
  Every exclusion Londa has seen counts, including one that has since ended.
- **No marketing consent:** a marketing message to a player with no opt-in on record, or who opted
  in only after it was sent.

A service message needs no marketing consent, but should still never reach a locked or excluded
player.

**Messages sent** (`/sent`, under Records) shows the count read and the count that reached a
held-back player, by reason. It then names each message: player, when, message id, campaign,
channel, and why in a sentence. A protection officer, an operator admin and a viewer see it.
A retention lead does not: it says why a player is locked.

**The pack** ends section 5 with the month's count: "The operator's sending tool sent N messages
in the month, by its own file. M reached a player held back when it was sent: a locked, b
self-excluded, c with no marketing consent." With no file for the month, it says the pack cannot
say. Counts only, as everywhere in the pack. It still prints to four pages.

**Proven on a generated campaign file.** The sample generator now writes `sends.csv`. It holds
four weekly campaigns to players who had opted in, and eight planted messages, each with the
answer Londa must give, kept in the manifest:

| Planted | Londa must say |
|---|---|
| A win-back offer to a player with no opt-in | No marketing consent |
| A password notice to the same player, as a service message | nothing |
| A welcome offer three minutes before the player opted in, purpose left empty | No marketing consent |
| An offer two days before the player asked to self-exclude | nothing |
| An offer fourteen days into a six-month exclusion | Self-excluded |
| An offer between the request to exclude and the exclusion being applied | Self-excluded |
| An offer to a player locked for harm at Concern | Locked |
| An offer the day before the week of a new lock began | nothing |

On the full sample (2 272 messages), all eight are answered as the manifest says. Two more of the
campaign's own messages reached generated players whom Londa had locked for harm. The sending
tool knew nothing of Londa's locks: this is the case the check exists for. The check reads 2 272
messages in about 30 ms. The six existing sample files are byte for byte unchanged.

## 7. The landing page

`/` is now the landing page, built as DESIGN.md describes:

- left-aligned, in paper and ink;
- the headline, then a real Desk on the sample with the ribbon;
- three sections, each with one real screen: the reason line, the lock, the evidence pack;
- who it is for, how the files get in, and how to get in touch.

The pictures come in both themes and are made by `scripts/landing-shots.mjs` from the running
product. **Open the demo** goes to the Desk, or to Requests for the platform owner. There is no
pricing, no customer, and no figure that was not measured.

## 8. The demo script and the gate

`docs/DEMO.md`: seven minutes, from the landing page and the Desk to a signed pack, through
Protect, Keep, a promo list, Messages sent, the pack and the audit log. It says how to start the
demo with the clock pinned so the figures match, and what to do when something looks wrong.

`tests/e2e/demo.spec.ts` follows it four times, on a fresh import each time:

- on a laptop (1280 by 800) and on a phone (390 by 844);
- in the light and the dark theme.

It moves only by what a person would press: the rail on a laptop; on a phone, the tab bar or
More (the tab bar holds each role's first four places). The account menu changes role. Each run
reaches the signed pack and finds the steps in the audit log, with no sideways scroll.

## Proof

On the production build (`npm run build`, then the tests' own `next start`), 2026-12-04:

- `npm test`: 184 unit tests pass. New: the generator's campaigns go only to players who opted in
  before the message, the eight planted messages and their answers, a campaign name with a comma
  is quoted; the sends file passes the importer's own validation. `npm run lint` is clean.
- `npx playwright test`: 113 pass. The full run passed 109 and failed one; the audit counts
  expected six imports, now seven, and the four audit tests then passed on their own. New in
  this phase:
  - `walk.spec.ts` (6): every route, every role, three widths, two themes, axe for two roles.
  - `sent.spec.ts` (3): every planted breach named with its reason, no control named, every
    other listed message borne out in plain SQL, the pack's count equal to the screen's, a
    retention lead refused, a viewer let in, and the empty state.
  - `states.spec.ts` (3): empty, stale, read-only.
  - `keyboard.spec.ts` (3): skip link, ring at every stop and its colour, dialog and menu focus.
  - `demo.spec.ts` (4): `docs/DEMO.md` on a laptop and a phone, light and dark.
  - Changed: the import counts (seven files), the viewer's rail and the phone's More sheet
    (Messages sent), and `/` now opening the landing page.
- Viewed in a browser, light and dark, 1280px and 360px: Messages sent, the landing page, the
  stale Desk, the Record action dialog by keyboard, and the demo's screens. Print was viewed as
  print media and as PDF from the dark theme. Screenshots: `screenshots/phase-9/`.
- The full sample (5 000 players) was imported with its seventh file, and the check was read
  against the manifest: 8 of 8.

## Choices made here, confirmed by the owner on 2026-12-04

These are business facts chosen so the phase could be built. The owner confirmed them all:

- **When a lock starts for the check:** the Monday of the week its list was for. Londa built the
  list from the data to the Sunday before. The operator may only have seen it later that Monday.
- **An exclusion counts from the request**, not from when it was applied.
- **A message with no purpose is marketing.** A service message needs no marketing consent.
- **Breaks are not checked.** The players file gives the day a break ends, not the day it began,
  so a message cannot be placed inside one.
- **Who sees Messages sent:** those who read the evidence. Not the retention lead, who runs the
  campaigns.
- **The landing page's contact:** info@londaza.com (londaza.com is the domain). `LONDA_CONTACT_EMAIL`
  can override it.

## What could not be proven

- **A stranger.** The gate asks for someone who has never seen Londa to follow the script unaided.
  A machine followed it on four set-ups. No person has yet.
- **The loading skeletons in a browser.** Moving between screens keeps the old screen until the
  new one is ready, and a full load on this data streams too fast to catch the skeleton. They are
  in place and shaped like their screens, but they were not seen.
- **The error state** was not triggered.
- **Real devices and other browsers.** The phone is Chromium at a phone's size, with touch. No
  iPhone, Android phone, Safari or Firefox was used.
- **A screen reader and 200% text.** The sweep is automated (axe). Nobody listened with NVDA or
  VoiceOver, and text at 200% was not checked.
- **Paper.** Print was checked as Chromium's print to PDF and in print media, not on a printer.
- **Consent at the moment of sending** is what Londa last knew. It learns of a change only when
  a players file arrives, and the file carries only the latest opt-in date. An opt-out and a new
  opt-in between two imports would not be seen.

# Londa - Design and Experience

The design system and the screen-by-screen experience in one document, so the look and the
behaviour never drift apart. Read with `TO_START_EVERY_SESSION.md` (rules and stack) and
`ROADMAP.md` (the phased build).

---

## 1. The idea

**A well-kept ledger on a tidy desk.**

The people who use Londa are doing careful work about real people's money. The interface should
feel like the tools careful people have always used for that: ruled paper, ink, a margin for
notes, a stamp when something is settled. Not a casino. Not a growth dashboard. Not a wellness app.

Three principles hold every decision:

1. **Reasons before scores.** The most important thing on any row is the sentence that says what
   the player did. Numbers support the sentence, never the other way round.
2. **Two trays, one desk.** Keep and Protect sit side by side so nobody can work one and forget
   the other. The lock between them is visible, not buried in a setting.
3. **Quiet until it matters.** Almost everything is paper and ink. Colour is spent only on the
   three states that carry meaning: at risk of leaving, at risk of harm, locked.

### Tells to avoid

The brief is that this must not look machine-made. These are banned outright:

- A purple or blue-to-violet gradient anywhere.
- A row of three or four identical stat cards with an icon in a tinted circle.
- Emoji in the interface, in headings, or in empty states.
- A sparkle icon for anything.
- Glass blur panels, glowing borders, floating blobs.
- Pills on everything. A pill is used for one thing only (the lock tag).
- "Welcome back" greetings, exclamation marks, "Oops".
- Centred hero text over a screenshot at an angle.
- Stock illustrations of people at laptops.
- Any chart that exists to fill a space.

If a screen could belong to any SaaS product with the logo swapped, it is not finished.

---

## 2. Colour - paper, ink, and three signals

Most of the interface is warm paper and near-black ink. **Ink blue** is the working colour for
actions and links. Three signal colours carry meaning and are used nowhere else:

- **Ochre** means a player may leave (Keep).
- **Clay** means a player may be coming to harm (Protect).
- **Bottle green** means locked: protected from promotion.

There is deliberately no bright red and no bright green. This is not a win/lose screen.

### Light (default)

| Token | Hex | Role |
|-------|-----|------|
| `--paper` | `#F4F1EA` | app background |
| `--sheet` | `#FBFAF6` | panels, tables, the rail |
| `--sheet-2` | `#EFEBE2` | insets, table headers, the margin column |
| `--rule` | `#DDD7CA` | hairlines |
| `--rule-strong` | `#C6BFAF` | dividers, input borders |
| `--ink` | `#1C1B19` | primary text |
| `--ink-2` | `#55514A` | secondary text |
| `--ink-3` | `#6E695F` | captions, quiet icons (darkened from `#8A857B` to pass AA) |
| `--blue` | `#322E7A` | primary action, links, active nav, focus ring |
| `--blue-press` | `#262360` | hover and pressed |
| `--blue-soft` | `#E7E6F4` | selected row, active nav background |
| `--ochre` | `#8F5712` | Keep: text and marks (darkened from `#A8691A` to pass AA) |
| `--ochre-soft` | `#F3E6CF` | Keep: tint |
| `--clay` | `#A8432F` | Protect: text and marks |
| `--clay-soft` | `#F4DDD6` | Protect: tint |
| `--lock` | `#2E5E57` | Locked: text and marks |
| `--lock-soft` | `#DCE9E5` | Locked: tint |

### Dark

| Token | Hex |
|-------|-----|
| `--paper` | `#131210` |
| `--sheet` | `#1F1D1A` |
| `--sheet-2` | `#2A2723` |
| `--rule` / `--rule-strong` | `#38342E` / `#524C43` |
| `--ink` / `--ink-2` / `--ink-3` | `#F0ECE3` / `#B8B2A6` / `#9C968A` |
| `--blue` / `--blue-soft` | `#B3B1F0` / `rgba(179,177,240,.18)` |
| `--action` / `--action-press` / `--on-action` | `#5753B5` / `#615DC0` / `#FBFAF6` |
| `--ochre` / `--ochre-soft` | `#E0AA55` / `rgba(224,170,85,.18)` |
| `--clay` / `--clay-soft` | `#E8927D` / `rgba(232,146,125,.18)` |
| `--lock` / `--lock-soft` | `#86C4B8` / `rgba(134,196,184,.18)` |
| `--ribbon` / `--on-ribbon` | `#3B372F` / `#F0ECE3` |
| `--scrim` | `rgba(0,0,0,.62)` |

Revised 2026-12-03 after the first dark pass looked flat. Four rules came out of it:

- **A filled button has its own tokens** (`--action`, `--on-action`). In light they equal
  `--blue`. In dark the fill stays a deep blue with light text: the pale link blue as a fill
  reads as washed out.
- **The scrim behind a dialog is its own colour**, dark in both themes. It is never built from
  `--ink`, which is light in the dark theme and fogs the page.
- **The sample ribbon in dark is a band lighter than the page**, not an inverted white bar.
- Things that float (menus, dialogs) take a `--rule-strong` border, and in dark a heavier shadow,
  so they lift off a panel of the same colour.

`tests/unit/theme.test.ts` reads both palettes from the stylesheet and fails the build if a text
pairing drops under AA or two layers become too close to tell apart.

Two themes, light by default, set before first paint so there is no flash. Check every text and
tint pairing for WCAG AA at build and adjust the hex, not the rule. Meaning is never carried by
colour alone: every signal also has a word and a mark.

---

## 3. Type - three faces, each with a job

| Face | Used for | Why |
|------|----------|-----|
| **IBM Plex Sans** | All interface text | A plain, slightly technical grotesque that does not read as a default |
| **IBM Plex Mono** | Player codes, money, counts, dates in tables, rule ids | These are things people compare down a column and copy exactly |
| **Source Serif 4** | The evidence pack and other printed documents only | A document for a regulator should read like a document |

Self-hosted. No other faces. The serif never appears in the app chrome.

| Role | Face | Size | Weight | Notes |
|------|------|------|--------|-------|
| Page title | Sans | 20px | 600 | tracking -0.01em |
| Tray title | Sans | 15px | 600 | |
| Reason line | Sans | 14px | 400 | the most-read text in the product, line-height 1.45 |
| Body | Sans | 14px | 400 | |
| Label, table header | Sans | 12px | 500 | uppercase, tracking 0.04em, `--ink-3` |
| Player code | Mono | 13px | 500 | |
| Figures in rows | Mono | 13px | 400 | tabular, right-aligned |
| Ledger line figures | Mono | 22px | 500 | |
| Caption | Sans | 12px | 400 | `--ink-3` |
| Document body | Serif | 11pt | 400 | print only |
| Document heading | Serif | 16pt | 600 | print only |

Money is always rands with a thin space for thousands and no cents in lists: `R 12 400`. Cents
appear only on a player's transaction ledger. One formatter (`lib/format.ts`), deterministic on
server and client.

---

## 4. Space, edges, motion, icons

- **Grid:** 4px base. Row height 44px in lists, 36px in dense ledgers. Panel padding 20px. Page
  gutter 24px, 16px on a phone.
- **Edges:** radius 4px on panels and inputs, 3px on tags, fully round only on the lock tag and
  avatars. Structure comes from **hairline rules**, not shadows. Panels sit flat on the paper with
  a 1px `--rule` border.
- **Shadow:** exactly one, for things that float (menus, dialogs):
  `0 8px 24px -12px rgba(28,27,25,.28)`. Nothing else casts one.
- **The margin:** lists and ledgers have a narrow left column on `--sheet-2`, like a ruled page.
  Signal marks live there. It is the product's visual signature and appears on every list.
- **Motion** is short and mechanical, never bouncy:
  - Hover and colour: 120ms.
  - Rail collapse: width 220ms, labels fade 120ms.
  - Rows entering a list: 6px rise and fade, 180ms, staggered 20ms, first paint only.
  - **The one composed moment:** when a player is locked, the row's promo eligibility is struck
    through with a line drawn left to right (240ms) and the lock tag presses in. It happens once,
    where the user is looking, and it means something.
  - `prefers-reduced-motion`: everything off, final state shown.
- **Icons:** Lucide at 1.5 stroke, 16px in rows, 18px in the rail. Used sparingly. No icon sits in
  a tinted circle.

---

## 5. The shell

### 5.1 Rail (216px, collapses to 60px)

- **Head:** the mark and "Londa", the operator name beneath in `--ink-3`.
- **Work:** Desk · Keep · Protect · Promo lists
- **Records:** Players · Consent · Exclusions · Evidence · Audit
- **Setup:** Imports · Rules · Team · Settings
- Active item: `--blue-soft` background, `--blue` text, a 2px bar on the left edge.
- Keep and Protect carry this week's open count in mono. Nothing else has a badge.
- **Foot:** theme switch, collapse.

**On a phone (640px and below) there is no rail and no hamburger.** A tab bar sits on the bottom
edge: the first four places the role can go, each an icon with its label beneath, and a fifth tab,
More, that raises a sheet from the bottom edge with the rest of the menu and the theme switch.
The active tab is ink blue with a 2px bar on its top edge. The bar is 56px tall plus the phone's
safe area, and the page leaves room for it so nothing hides behind it.

Role scoping uses the same rail with items removed. A retention lead does not see Rules, the
Exclusions log, Evidence or Audit. A viewer sees Desk, Evidence and Audit only. The platform
console is a separate place with its own rail and is not linked from an operator's.

### 5.2 Top bar (56px, sticky, solid `--sheet`, 1px rule beneath)

Left: page title. Centre-left: the **week picker** ("Week 49 · 30 Nov to 6 Dec", arrows either
side). Right: the **freshness line**, search (`/` to focus), the account menu.

The freshness line is always visible and never decorative:

- `Data to Sun 29 Nov · imported 2 days ago` in `--ink-2` when current.
- After 8 days it reads "Import due" in `--ink` at weight 500, with a small clock mark.
- After 15 days it reads "Lists are out of date" in `--ink` at weight 600 on a `--sheet-2` inset
  with a `--rule-strong` border, and the Desk says so in words.

It never borrows ochre or clay. Those mean a player, not a file.

### 5.3 The sample ribbon

When the environment runs on generated data, a 28px strip sits above the top bar:
`Sample data. These players are not real.` It cannot be dismissed and it prints.

### 5.4 Content

Max width 1280px. Left-aligned, not centred, so the eye starts where the lists start. Desktop
first, because this is desk work, but every screen holds together at 360px (section 10).

---

## 6. Components

- **Ledger line.** The answer to the stat-card row. One ruled strip across the top of a page
  holding up to five figures in mono with a label under each, separated by hairlines:
  `34 to keep · 9 to protect · 12 locked · 86% contacted · 2 overdue`. No icons, no cards, no
  trend arrows unless the trend is the point.

- **Tray.** A panel with a title, a count, a one-line description, and a list. The Desk has two.
  Keep's title rule is ochre, Protect's is clay.

- **Player row.** The core unit. From the left: the margin (signal mark), the **player code** in
  mono, the **reason line** (the first reason in full, "+2 more" if there are others), a level
  word (Watch / Concern / Act now, or Likely / Very likely for Keep), last active, an owner
  initial, and one action. The whole row opens the player page, except for a viewer, for whom
  it is plain text. A retention lead's Protect rows carry no reason line.

- **Reason line.** A sentence built from a rule template and real values. Always past tense,
  always specific, never a judgement:
  - "Deposited 6 times on Sat 28 Nov. Usual is 1."
  - "No bet in 16 days. Usually bets every 4."
  - "Cancelled a withdrawal twice in the last 14 days."
  - "Deposited within 30 minutes of an estimated balance near zero, 4 times since Mon 23 Nov."
  A reason that rests on the estimated balance always carries the word "estimated".
  Each reason can be expanded to show the rule id, its version and the threshold it crossed.

- **Lock tag.** The one pill in the system: bottle green, a small padlock, the word "Locked", and
  on hover the reason and since when. It appears on a player wherever that player appears.

- **Level word.** Plain text with a mark in the margin, not a coloured badge. Watch is one tick,
  Concern two, Act now three. The same marks print in black on the evidence pack.

- **The trace.** The player page's main view: a ruled, dated ledger of everything that happened
  (deposits, bets, withdrawals, bonuses, limit changes), with flags written in the margin beside
  the rows that raised them, like annotations. It answers "why was this flagged" by showing it.

- **Action log.** What staff did about a player, newest first: who, when, what, and a note.
  Entries cannot be edited, only followed by another entry.

- **Record action dialog.** A short list of real actions (checked in by phone, sent safer-gambling
  message, limit offered, limit set, break applied, referred to the helpline, reviewed and no
  action needed) and a required note. No free-text-only path, so the evidence pack can count.

- **List builder.** Filters on the left, the resulting players on the right, and between them a
  **held-back panel** that shows who was removed and why: "12 locked, 31 no marketing consent, 3
  in this week's comparison group". The panel cannot be collapsed. Removed players can be viewed
  but not added back. "Held back" is this panel's word and is used nowhere else.

- **Filter sentence.** When a plain-language question is used, the filter it produced is shown as
  an editable sentence before anything runs: "Players who deposited by voucher at least 3 times
  last week and have not bet since." The user confirms or corrects it.

- **Import steps.** Upload, match columns, check, commit. Each step shows counts and the first
  problems in full. A refused file names the column and the reason.

- **Document sheet.** The evidence pack on screen is the printed page: A4 proportions, serif,
  black marks, the operator's name and licence number at the head, page numbers at the foot.

- **Table.** For players, consent, exclusions, audit. Header on `--sheet-2`, the margin column,
  mono figures right-aligned, sort on click, row actions in a three-dot menu. **A row answers a
  click anywhere on it**, lifts to `--sheet-2` under the pointer and shows a pointing hand. A row
  about something with a page of its own (a player, an import, a promo list, a month's pack, an
  invoice) goes to that page. A row that is itself the record (an audit entry, a message sent, an
  exclusion, a break, a lock, a consent record, a team member, a key, a file a connector read, a
  version of the rules, a piece of background work) ends in a **Details** button and opens a record
  card. A link or button inside a row keeps its own job. No row that stands for a record is dead.
  A table that is only figures (a week's results, a day's seal, the table behind a chart) is read
  where it stands and does not pretend to open.

- **Marketing header.** Stays at the top of the marketing page as it scrolls, on `--paper`, and
  takes a rule beneath it once the page has moved. From 1101px the parts of the page sit along it
  and the one being read is entered like a row: a small sheet with its margin mark at the left
  (ochre for Keep, clay for Protect, green for the lock, ink otherwise). No underline. Below that they fold into one
  button, **Contents**, whose sign is the ledger's margin, its dot and three ruled lines. It opens
  a contents page: the parts numbered 01 to 08 down a margin column on `--sheet-2`, each with a
  line saying what is there, the part being read marked "You are here", and the two ways forward
  along its foot. It comes down 6px from the header in 180ms. It is not a hamburger.

- **Record card.** One record taken out of its ledger to be read on its own. It is never a bare
  box: it keeps the ledger's margin down its left edge on `--sheet-2` with the list's mark in it
  (ochre, clay, bottle green, or a plain rule); above its name, the kind of record in small mono
  capitals; beside the name, a **stamp** saying how it stands (Sealed, Running, Ended, Locked,
  Released), square-cornered at 3px, never a pill; then the facts as ruled lines, label in the
  label face and codes and dates in mono; a note on `--sheet-2` saying what the facts mean; and a
  foot on `--sheet-2` with where to go next, the main way forward as the one filled button. It
  opens with the scrim fading (120ms) and the card rising 6px (180ms). On a phone it rises from
  the bottom edge at full width. It shows only what its row already held: opening one reads
  nothing new about a player, and the player's page stays the audited way in.

- **Empty state.** One sentence saying what will appear here and the one action that makes it
  appear. No illustration.

- **Blocked state.** Names the reason and the next step: "This list cannot be exported because
  the import is 16 days old. Import this week's files to continue."

- **Skeleton, toast, dialog, menu, switch, date picker.** One of each, used everywhere.

### 6.1 Nothing default

Nothing on screen may look like a browser default. Every control is a Londa component in
`components/ui/`, drawn from the tokens above, and screens are built only from those components.

- **Ours, always:** button, text input, search, select (a Radix listbox, never the native
  dropdown), checkbox, radio, switch, date picker, week picker, file drop, dialog, menu, tooltip,
  toast, tabs, table, scrollbars, focus ring, text selection colour.
- **Never:** a native `<select>` dropdown, `alert()`, `confirm()` or `prompt()`, the native date
  or file input chrome, a `title` attribute tooltip, the browser's default focus outline, default
  link blue, default form validation bubbles, a default scrollbar.
- **Still real underneath:** a Londa button is a `<button>`, a Londa input is an `<input>` with a
  `<label>`. Custom means custom to look at and use, not `div`s pretending to be controls.
  Keyboard and screen readers must work exactly as section 10 says.
- **One base reset** in `app/globals.css` removes every user-agent style, so an unstyled element
  is visibly unstyled in review and never ships looking like a default.
- A lint rule fails the build on a raw `<button>`, `<input>`, `<select>`, `<textarea>` or
  `<dialog>` outside `components/ui/`.
- The approved look is the design preview (identity and screens). New screens match it.

---

## 7. The mark and the voice

- **Mark:** a small square of ruled lines with one line struck through and a dot in the margin.
  It is the product in miniature: a ledger, a decision, a note. Ink on paper, no gradient.
- **Wordmark:** "Londa" in Plex Sans 600.
- **Voice:** plain, exact, unhurried. Sentence case. Active verbs. A button and the confirmation
  it produces share a word ("Record action" then "Action recorded").
- **About players:** never a label, always a behaviour. Not "problem gambler" but "showing three
  risk markers". Not "churned" but "has not bet in 16 days".
- **About results:** state the number and what it rests on. "Over the last 8 weeks, 212 of 304
  players open to contact bet again within 14 days (241 were contacted). Of the 33 in the
  comparison group, 17 did." The fair comparison is everyone open to contact against the
  comparison group, never only the ones staff chose to reach. If the group is small, say "too
  few to say".
- **Errors:** say what happened and what to do. No apology, no jokes.
- **AI output** is marked "AI draft" until a person edits and approves it.

---

## 8. Screen by screen

### The Desk (`/desk`) - home for every role

The week at a glance, in this order:

1. The ledger line.
2. Two trays side by side: **Keep** (ochre rule) on the left, **Protect** (clay rule) on the
   right, ten rows each, with "See all" beneath.
3. Between and below them, **Locked this week**: players who moved from promotable to locked,
   with the lock reason category (never the harm signals behind it, for a retention lead). This
   is where the lock becomes visible to the retention lead.
4. **Overdue**: Protect entries at Act now with no recorded action after 2 working days.
5. A single line on last week: contacted, kept, actions recorded.

On a phone the trays stack, Protect first.

### Keep (`/keep`)

The full list for the selected week. Filters: level, product (sports, lucky numbers), reason,
owner, contacted or not. Each row shows whether the player is in this week's comparison group
(those rows are greyed and cannot be contacted through Londa). Locked players are not on this
list at all, and neither is anyone who was locked or at Concern in the last 90 days. A player
with no marketing opt-in is listed, marked "No marketing consent", with no contact action.
Actions: assign, mark contacted with channel and offer, add to a promo list. A "Results" tab
shows earlier weeks and a pooled 8-week view: players open to contact against the comparison
group, with counts, and how many of the first group were actually contacted.

### Protect (`/protect`)

The full list. Sorted by level, then by days without action. Filters: level, reason, owner,
status (open, in hand, reviewed). No comparison group, no export to marketing, no offer field.
Every row's action is "Record action". Act now rows with no action after 2 working days are
marked overdue in the margin.

### Player page (`/players/[code]`)

- Head: the player code, registered date, products used, lock tag if locked, consent state.
- Left: **the trace**, with a range control (30, 90, 180 days) and the flags in the margin.
- Right: current reasons in full, each expandable to its rule; the action log; a small rhythm
  chart (deposits per week as thin bars, the player's own usual range as a band).
- Opening this page writes an audit row. The page says so in its foot.
- The balance column in the trace is headed "Est. balance", because it is rebuilt, not received.
- For a retention lead, a locked player's page is the head and the lock reason category only,
  with one line saying why the rest is not shown. For other players their trace has no Protect
  annotations in the margin.

### Promo lists (`/lists`, `/lists/new`, `/lists/[id]`)

The list builder. Saved lists show their filter sentence, size, held-back counts, who built them
and when. Export produces a file of player codes only, stamped with the import date it was built
on, and is refused if the import is stale. Every export is audited.

### Consent (`/consent`)

The ledger of who has opted in, by which channel, when, and the source file. Searchable by player
code. Shows the overall figure with its base: "8 412 of 19 870 players have opted in".

### Exclusions (`/exclusions`)

Self-exclusions and cooling-off breaks: when requested, when applied, until when, and the import
each was first seen in. Flags any exclusion not applied on the day it was requested, because that
is what a board will ask. Players under review are listed here too, with who placed the review,
when, and the note.

### Evidence (`/evidence`, `/evidence/[month]`)

The monthly pack as a document sheet: summary, players flagged by level, time from flag to first
action, actions by type, exclusions handled, promotions withheld by the lock, rule versions in
force, and a signature block. Generate, review, sign, download. A signed pack cannot be changed.

### Imports (`/imports`, `/imports/new`)

History of files with row counts, date range covered, who imported, and any rows set aside. The
four-step import. A saved column mapping per operator so week two is two clicks.

### Rules (`/rules`)

Every signal with its plain-language definition, its threshold, whether it is on, and how many
players it flagged this week. A protection officer or admin may change a threshold within a
permitted range: the screen shows how the lists would have changed last week before saving, and
the change is versioned and audited. Signals that are off say why: "Needs legal review" or
"Needs session data". The quiet-after-harm period is shown here with the number of players it
kept off the Keep list this week.

### Team, Settings, Audit

Team: invite, role, 2FA state. Settings: operator profile and licence, working week, comparison
group size, overdue window. Audit: who opened, exported, released, changed or generated what.

### Platform console (`/platform`)

Operators and their licence checks, plans, default rule set, platform audit. Opening an
operator's data requires a reason and is visible in that operator's own audit log.

### Landing page (`/`)

The marketing page. It has to tell a bookmaker who has never heard of Londa what it is, who it
is for, what a week with it looks like and what it is worth, with nobody there to explain.
Left-aligned, in the product's own paper and ink, and every picture a real screen on sample data
with its caption saying so. A small screen is given the same screens as a phone shows them.

In order: a line naming the kind of product and who it is for; the headline, which says what it
does in one sentence; three short facts and the two ways forward (the demo, a pilot); a real
Desk; the three questions it answers; how a week goes; Keep, what it notices and the drafts;
results; Protect, what it notices and one player's page; the lock and the check on what was
sent; the evidence pack; what each role gets; the rules; the files; the data; what Londa does
not do; the pilot's sixty days; questions; and the way to get in touch.

Lists are set as ledgers, with the list's mark in the margin, never as rows of icon cards. No
pricing until pricing is decided. No customer logos until there are customers. No statistics we
did not measure: the only figures are the product's own rules and what the sample screens show.
The pictures and their sizes come from `scripts/landing-shots.mjs`, run again whenever a screen
or the sample changes.

---

## 9. States every screen has

- **Loading:** a skeleton that matches the final layout.
- **Empty:** one sentence and one action.
- **Stale:** the freshness line changes its words and weight (section 5.2) and the affected
  actions are blocked with a reason.
- **Blocked:** names the rule that stopped it (lock, consent, stale import, role).
- **Error:** what failed, whether anything was saved, what to do next.
- **Read-only:** for viewers, actions are absent, not disabled.

---

## 10. Responsive, accessibility, print

- **Responsive:** every screen works at every width, checked by a test that walks each route at
  1280px, 820px and 360px and fails on sideways scroll. Desktop first at 1280px. At 820px the rail
  collapses to icons and the Desk trays stack. At 640px and below the rail gives way to the bottom
  tab bar (section 5.1). At 360px tables become stacked rows with the reason line leading, the list builder
  becomes two steps, and the trace keeps its margin. Nothing scrolls sideways at page level.
- **Accessibility:** WCAG 2.2 AA in both themes. Full keyboard operation with a visible ink-blue
  focus ring. Every signal has a word. Tables have real headers. Dialogs trap focus and return it.
  Targets at least 40px. Text to 200%.
- **Print:** the evidence pack, a player page and any list print cleanly in black on white with
  the margin marks intact. The sample ribbon prints.

---

## 11. Build order for the interface

1. Tokens, the three faces, the 4px scale, both themes with no flash.
2. The shell: rail, top bar with week picker and freshness line, sample ribbon.
3. Player row, reason line, level marks, lock tag, the margin. Get these right first, since every
   screen is made of them.
4. Tray and ledger line, then the Desk.
5. Table, then Keep and Protect.
6. The trace and the player page.
7. List builder with the held-back panel.
8. Import steps.
9. Document sheet and the evidence pack.
10. Rules, consent, exclusions, audit, team, settings.
11. States, the 360px pass, dark theme pass, print pass, the lock moment.
12. Landing page last, using real screens.

*Londa (working name) · Paper, ink and three signals · Light default, dark companion*

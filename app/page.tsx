import type { Metadata } from "next";
import Image from "next/image";
import type { ReactNode } from "react";
import { buttonClass, LinkButton } from "@/components/ui/Button";
import { Disclosure } from "@/components/ui/Disclosure";
import { Mark } from "@/components/ui/Mark";
import { RowDialog } from "@/components/ui/RowDialog";
import { isSerious, thresholdFor } from "@/lib/engine/reasons";
import { DEFAULT_RULE_SET, SIGNAL_NAME } from "@/lib/engine/rules";
import { SESSION_SIGNALS, type SignalId } from "@/lib/engine/types";
import { cx } from "@/lib/cx";
import { isSampleData } from "@/lib/env";
import { homeFor } from "@/lib/home";
import { formatThreshold, THRESHOLD, thresholdValue } from "@/lib/rules/spec";
import { getSession, getSignedInUser } from "@/lib/session";
import shots from "@/public/landing/shots.json";

// The marketing page (DESIGN.md, Landing page): left-aligned, in the product's own paper and ink,
// every picture a real screen on the sample bookmaker with the ribbon showing. It has to tell a
// bookmaker who has never heard of Londa what it is, who it is for, what a week with it looks
// like and what it is worth, with nobody there to explain. No pricing, no customer logos, no
// figure that was not measured: the only numbers on it are the product's own rules and what the
// sample screens show. The pictures and their sizes are made by scripts/landing-shots.mjs.

export const metadata: Metadata = {
  title: { absolute: "Londa: player retention and responsible gambling for South African bookmakers" },
  description:
    "Each week Londa reads the files your betting platform already exports and gives your team two lists: the players about to leave and the players who may be coming to harm, each with the reason. Anyone at risk is kept off every promotion.",
};

type ShotName = keyof typeof shots;
type WideShot = Exclude<ShotName, `${string}-phone`>;
type Tone = "keep" | "protect" | "lock";

const TONE: Record<Tone, string> = { keep: "bg-ochre", protect: "bg-clay", lock: "bg-lock" };

/** Both themes of one picture. Each shows in its own. */
function Pair({ file, alt, first }: { file: ShotName; alt: string; first?: boolean }) {
  const [width, height] = shots[file];
  return (
    <>
      <Image src={`/landing/${file}-light.png`} alt={alt} width={width} height={height} className="only-light h-auto w-full" priority={first} />
      <Image src={`/landing/${file}-dark.png`} alt={alt} width={width} height={height} className="only-dark h-auto w-full" />
    </>
  );
}

/** A real screen. A small screen is given the same screen as a phone shows it, where one was taken. */
function Shot({ name, alt, caption, className }: { name: WideShot; alt: string; caption?: string; className?: string }) {
  const phone = `${name}-phone`;
  const small = phone in shots ? (phone as ShotName) : null;
  return (
    <figure className={cx("flex flex-col gap-2", className)}>
      <div className="overflow-hidden rounded-panel border border-rule-strong bg-sheet">
        {small ? (
          <>
            <div className="mx-auto max-w-[420px] rail:hidden">
              <Pair file={small} alt={alt} />
            </div>
            <div className="hidden rail:block">
              <Pair file={name} alt={alt} first={name === "desk"} />
            </div>
          </>
        ) : (
          <Pair file={name} alt={alt} />
        )}
      </div>
      <figcaption className="text-[12px] text-ink-3">{caption ? `${caption} Sample data.` : "Sample data. These players are not real."}</figcaption>
    </figure>
  );
}

function Label({ children, tone }: { children: ReactNode; tone?: Tone }) {
  return (
    <p className="flex items-center gap-2 font-mono text-[12px] tracking-[0.08em] text-ink-3 uppercase">
      {tone ? <span aria-hidden="true" className={cx("h-3 w-[3px] shrink-0 rounded-full", TONE[tone])} /> : null}
      {children}
    </p>
  );
}

const H2 = "text-[24px] leading-[1.2] font-semibold tracking-[-0.01em] rail:text-[28px]";
const H3 = "text-[17px] leading-snug font-semibold";
const BAND = "scroll-mt-[calc(var(--ribbon-h)+24px)] border-t border-rule pt-12";
const LEDGER = "overflow-hidden rounded-panel border border-rule bg-sheet";

function P({ children }: { children: ReactNode }) {
  return <p className="text-[15px] leading-[1.6] text-ink-2">{children}</p>;
}

/** A part of the page with its label and title on the left and whatever shows it beside. */
function Split({ id, label, tone, title, children, shot }: { id?: string; label: string; tone?: Tone; title: string; children: ReactNode; shot: ReactNode }) {
  return (
    <section id={id} className={cx(BAND, "grid gap-8 desk:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] desk:gap-12")}>
      <div className="flex max-w-[540px] flex-col gap-4">
        <Label tone={tone}>{label}</Label>
        <h2 className={H2}>{title}</h2>
        {children}
      </div>
      {shot}
    </section>
  );
}

/** One signal: what it notices in plain words, and a real line it wrote on the sample bookmaker. */
type SignalRow = { id: SignalId; what: string; code: string; line: string };

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-t border-rule pt-3">
      <dt className="text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase">{label}</dt>
      <dd className="text-[14px] leading-[1.5] text-ink-2">{children}</dd>
    </div>
  );
}

/** Everything about one signal, read from the rule set Londa ships with, for the dialog its line opens. */
function SignalFacts({ tone, signal }: { tone: "keep" | "protect"; signal: SignalRow }) {
  const rules = DEFAULT_RULE_SET;
  const moves = THRESHOLD[signal.id];
  const now = thresholdValue(rules, signal.id);
  const serious = isSerious(signal.id, rules);
  const needs =
    SESSION_SIGNALS.includes(signal.id)
      ? "The game sessions file. Without it this signal is skipped, and the week's run says so."
      : signal.id === "P8"
        ? "The limit changes file. Without it this signal is skipped, and the week's run says so."
        : signal.id === "K5"
          ? "The bonuses file."
          : signal.id === "K6"
            ? "Bets that name their league or draw. It reads sport, racing and lucky numbers."
            : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-panel border border-rule">
        <p className="border-b border-rule bg-sheet-2 px-3 py-1.5 text-[12px] text-ink-3">How it reads on the list. Sample data.</p>
        <div className="flex items-stretch">
          <div className="flex w-7 shrink-0 justify-center gap-[3px] bg-sheet-2 pt-3.5" aria-hidden="true">
            <span className={cx("h-3 w-[3px] rounded-full", TONE[tone])} />
            {serious ? <span className={cx("h-3 w-[3px] rounded-full", TONE[tone])} /> : null}
          </div>
          <div className="flex flex-col gap-0.5 px-3 py-2.5">
            <span className="font-mono text-[13px] font-medium">{signal.code}</span>
            <span className="text-[14px] leading-[1.45]">{signal.line}</span>
          </div>
        </div>
      </div>
      <dl className="flex flex-col gap-3">
        <Fact label="The rule, as it ships">{thresholdFor(signal.id, rules)}</Fact>
        {moves && now !== null ? (
          <Fact label="What you can move">
            {moves.label}: {formatThreshold(moves, now)} now, anywhere from {formatThreshold(moves, moves.min)} to {formatThreshold(moves, moves.max)}. A change is
            previewed on last week&rsquo;s lists before it is saved.
            {tone === "protect" ? " Only a protection officer changes a Protect signal." : ""}
          </Fact>
        ) : null}
        <Fact label="What it leads to">
          {tone === "keep"
            ? "On its own it puts the player on Keep at Likely. With a second Keep signal, Very likely."
            : serious
              ? "It is marked serious: on its own it puts the player at Concern, and Concern locks them out of every promotion."
              : "On its own, Watch. With a second signal, Concern, and Concern locks the player out of every promotion."}
        </Fact>
        {needs ? <Fact label="What it needs">{needs}</Fact> : null}
      </dl>
    </div>
  );
}

/** What each signal notices, as lines in a ledger with the list's mark in the margin. Each opens to its rule. */
function Signals({ tone, title, note, rows }: { tone: "keep" | "protect"; title: string; note: string; rows: SignalRow[] }) {
  return (
    <div className={LEDGER} data-testid={`signals-${tone}`}>
      <div className={cx("border-t-2 px-5 py-4", tone === "keep" ? "border-t-ochre" : "border-t-clay")}>
        <h3 className="text-[15px] font-semibold">{title}</h3>
        <p className="text-[13px] text-ink-2">{note} Open one to see its rule.</p>
      </div>
      <ul>
        {rows.map((signal) => (
          <li key={signal.id} className="border-t border-rule">
            <RowDialog
              testId={`signal-${signal.id}`}
              title={SIGNAL_NAME[signal.id]}
              description={`${tone === "keep" ? "Keep" : "Protect"} signal ${signal.id}. ${signal.what}`}
              margin={<span className={cx("h-3 w-[3px] rounded-full", TONE[tone])} />}
              row={
                <>
                  <span className="text-[14px] font-medium">
                    {SIGNAL_NAME[signal.id]} <span className="ml-1 font-mono text-[12px] font-normal text-ink-3">{signal.id}</span>
                  </span>
                  <span className="text-[14px] leading-[1.45] text-ink-2">{signal.what}</span>
                </>
              }
            >
              <SignalFacts tone={tone} signal={signal} />
            </RowDialog>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Two columns of words in a ledger: a short name, then what it means. */
function Lines({ rows, wide }: { rows: [string, string][]; wide?: boolean }) {
  return (
    <ul className={LEDGER}>
      {rows.map(([t, d]) => (
        <li
          key={t}
          className={cx("grid gap-x-8 gap-y-1 border-b border-rule px-5 py-4 last:border-b-0", wide ? "rail:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : "rail:grid-cols-[200px_minmax(0,1fr)]")}
        >
          <h3 className="text-[15px] font-semibold">{t}</h3>
          <p className="text-[14px] leading-[1.5] text-ink-2">{d}</p>
        </li>
      ))}
    </ul>
  );
}

// Each line is the one Londa wrote for that planted player on the sample bookmaker, word for word.
const KEEP_SIGNALS: SignalRow[] = [
  { id: "K1", what: "Silent for more than twice the player's own usual gap between bets.", code: "P-90019", line: "Has not bet for 16 days. Usually bets every 4 days." },
  { id: "K2", what: "Paying in less than half of what they did over the six weeks before.", code: "P-90004", line: "Deposits averaged R 60 over the last 14 days, down from R 150 in the six weeks before." },
  { id: "K3", what: "Two or more deposits failed this week and none has gone through since.", code: "P-90005", line: "Had 2 deposits fail, the last on Sat 28 Nov, with no successful deposit since." },
  { id: "K4", what: "Withdrew almost everything after a win and has not bet since.", code: "P-90003", line: "Withdrew R 1 500 on Sun 22 Nov after a win, about 94% of the estimated balance, and has not bet for 8 days." },
  { id: "K5", what: "Finished a bonus and has not deposited in the week after.", code: "P-90006", line: "Met the wagering on a bonus on Fri 20 Nov and has not deposited in the 9 days since." },
  { id: "K6", what: "Skipped the league round or draw they play most weeks, twice running.", code: "P-90007", line: "Bet on PSL most Saturdays, and missed the last two: Sat 21 Nov and Sat 28 Nov." },
  { id: "K7", what: "Registered, made one deposit and never made a second.", code: "P-90002", line: "Registered on Tue 10 Nov, deposited once, and has not deposited again in 19 days." },
];

const PROTECT_SIGNALS: SignalRow[] = [
  { id: "P1", what: "The weekly total up by half or more, three weeks running.", code: "P-90009", line: "Deposits rose three weeks running: R 400, then R 650, R 1 100 and R 1 800." },
  { id: "P2", what: "Many deposits in one day, far above the player's own usual.", code: "P-90010", line: "Made 6 deposits on Sat 28 Nov. The usual is 1 on a day with deposits." },
  { id: "P3", what: "Paying in again within minutes of the balance running out, again and again.", code: "P-90010", line: "Deposited within 30 minutes of the estimated balance running out, 4 times in the last 7 days." },
  { id: "P4", what: "Cancelled their own withdrawals to keep playing.", code: "P-90011", line: "Cancelled 2 withdrawals in the last 14 days, on Fri 20 Nov and Thu 26 Nov." },
  { id: "P5", what: "A large share of play between midnight and five in the morning.", code: "P-90029", line: "Played 8 hours of 14 hours between midnight and 05:00 over the last 14 days." },
  { id: "P6", what: "A card or EFT deposit declined, then a voucher bought within the hour.", code: "P-90012", line: "A card deposit was declined and a voucher deposit followed within the hour, twice in the last 14 days." },
  { id: "P7", what: "Staking double their usual, each product measured against itself.", code: "P-90030", line: "Median stake on slots was R 3 a round over the last 14 days, up from R 1 in the six weeks before." },
  { id: "P8", what: "Raised or removed their own deposit limit more than once in a month.", code: "P-90019", line: "Raised or removed a deposit limit twice in the last 30 days, on Wed 4 Nov and Mon 9 Nov." },
  { id: "P9", what: "Sittings of four hours or more, several times in a week.", code: "P-90023", line: "Sat for 4 hours or more 3 times in the last 7 days, the longest 4 hours 40 minutes." },
  { id: "P11", what: "After a losing sitting, back within the hour at double the stake.", code: "P-90024", line: "Started again within the hour at double the stake a round or more after a losing sitting, 3 times in the last 14 days. The biggest loss before one was R 600." },
  { id: "P12", what: "Hours of play at a pace no person can weigh up.", code: "P-90025", line: "Played 3 hours 40 minutes in the last 7 days at 15 rounds a minute." },
  { id: "P13", what: "A betting or numbers player whose stake has moved to casino games.", code: "P-90026", line: "Casino games took 79% of the stake over the last 14 days (R 3 000), up from 0% in the six weeks before." },
  { id: "P14", what: "A week's loss far above anything in the player's own history.", code: "P-90027", line: "Lost R 2 500 over the last 7 days, more than in any of the six weeks before. The usual week lost R 400." },
  { id: "P15", what: "Time played climbing week after week.", code: "P-90028", line: "Time played rose three weeks running: 5 hours, then 7 hours 40 minutes, 11 hours 40 minutes and 17 hours 44 minutes." },
];

const QUESTIONS: [string, string][] = [
  [
    "Who is about to stop playing with us, and why?",
    "Keep lists every player whose own pattern has broken, with what changed in a sentence, while there is still time to do something about it.",
  ],
  [
    "Who may be coming to harm, and who is looking after them?",
    "Protect lists every player showing risk markers, with a named owner, a deadline for the first action and a record of what was done.",
  ],
  [
    "Can we show that nobody at risk was sent a promotion?",
    "The lock keeps them off every promotional list and export, and the Messages sent check names any message that reached one anyway.",
  ],
];

const RESULTS: [string, string][] = [
  ["In your own numbers", "How many players bet again, and what they deposited, for both groups over the same days."],
  ["Honest about chance", "It says in words how often a gap that size would turn up by luck: “about 1 time in 8. It could well be chance: more weeks will tell.”"],
  ["Too few to say", "When a group is too small for a percentage to mean anything, Londa says so and shows no percentage."],
  ["You decide what kept means", "A bet within 7, 14, 21 or 30 days. It is agreed once and written down."],
  ["Never on Protect", "There is no comparison group for players at risk. Protect reports actions taken and how soon, nothing else."],
];

const ROLES: { role: string; monday: string; gets: string[] }[] = [
  {
    role: "The retention lead",
    monday: "Opens Keep and works down it.",
    gets: [
      "A list in order of how likely each player is to leave, with the reason.",
      "A drafted message for each reason, ready to copy into your sending tool.",
      "Results against a comparison group, so a campaign is judged on what it changed.",
    ],
  },
  {
    role: "The protection officer",
    monday: "Opens Protect and starts with whoever is overdue.",
    gets: [
      "Every flag with the rule that raised it and the player's own records behind it.",
      "A deadline on each player and a place to record what was done.",
      "The month's evidence pack, generated and waiting for a signature.",
    ],
  },
  {
    role: "The operator admin",
    monday: "Brings in the files, or lets the connector do it.",
    gets: [
      "Columns matched once and remembered, whatever your platform calls them.",
      "A list of every file, the dates it covers and any rows set aside.",
      "The team, the roles and who may see what, in one place.",
    ],
  },
  {
    role: "The owner and the board",
    monday: "Reads the Desk: one line of figures for the week.",
    gets: [
      "How many players are at risk of leaving, and what was done about it.",
      "How many are on Protect, and whether every one was acted on in time.",
      "A signed monthly record, and an audit log behind every figure in it.",
    ],
  },
];

const DATA: [string, string][] = [
  ["No personal details", "Londa works on player codes. Only you can link a code to a person."],
  ["Yours alone", "Each operator's records are walled off by the database itself, not only by the application on top of it."],
  ["Londa's staff stay out", "Nobody at Londa sees your players in the ordinary course. A support visit is time-limited and logged, and your Settings show each one."],
  ["Everything on record", "Every action, every refusal and every automatic lock goes to an audit log with who did it. Nobody can edit it, including us."],
  ["A person decides", "Londa flags and explains. It never restricts, closes, sends or resolves anything on its own."],
  ["Leave when you like", "One action exports your records, deletes them and gives you a certificate of what was removed."],
];

const NOT: [string, string][] = [
  ["It does not message your players.", "Londa builds the list and drafts the wording. Your team sends from the tool you already use."],
  ["It does not decide for you.", "Nothing restricts, closes or resolves a player on its own. A person reads the reason and records the action."],
  ["It does not label anyone.", "A player is “showing risk markers”. There is no diagnosis and no score to explain to a board."],
  ["It does not sell to players at risk.", "Nothing on Protect feeds marketing, and a player who was locked is left alone by Keep for 90 days after."],
  ["It does not hold personal details.", "No names, phone numbers, email addresses or ID numbers. A file that carries them is refused."],
  ["It does not replace your CRM.", "It sits beside it and tells it who to contact, who to leave alone and why."],
];

const PILOT: [string, string, string][] = [
  ["Before day 1", "Set up", "The agreement is signed and your licence recorded. We match the columns of one real export with you, and you confirm it carries no personal details."],
  ["Week 1", "The first lists", "Your protection officer goes through Protect row by row and marks each flag right, noise or not sure. Every verdict is kept."],
  ["Weeks 2 to 4", "Tuned to your players", "The thresholds are moved from those verdicts. Each change is previewed first and saved as a new version of the rules."],
  ["Weeks 3 to 8", "Measured", "You choose what “kept” means for you. A comparison group runs every week, so the result is in your own numbers."],
  ["Month end, twice", "On record", "Two evidence packs, signed by your protection officer. You tell us what your board would want that is missing."],
  ["Day 60", "Your call", "A written report: how many flags were right, what Keep changed, the hours it saved. You say yes or no. There is no commitment either way."],
];

const FAQ: [string, string][] = [
  [
    "Does our IT team have to integrate anything?",
    "No. Londa reads CSV files your platform can already export. Someone uploads them each week, or your system drops them over SFTP and they come in by themselves. Nothing is installed on your side.",
  ],
  [
    "Which files does it need?",
    "Players, deposits, withdrawals and bets are enough to start. Bonuses, limit changes, game sessions and the file of what your sending tool sent each switch on more, and Londa says which signals are waiting on which file.",
  ],
  [
    "Our export does not look like anyone else's. Is that a problem?",
    "No. Columns are matched by what they mean and what the values look like, in any date layout, in rand or in cents, with your own words for products and statuses. You confirm the match once and it is remembered.",
  ],
  [
    "Does Londa contact our players?",
    "Never. It has no way to send anything. It builds the list, drafts the wording and holds back anyone who must not be contacted. Your staff send from your own tool.",
  ],
  [
    "Can our CRM or bonus engine check the lock before a promotion goes out?",
    "Yes. There is a read-only address your systems can ask: may this player be promoted, yes or no, and why. Your admin makes the key, and every question is logged.",
  ],
  [
    "Does it cover casino games as well as sport and lucky numbers?",
    "Protect reads every game a player plays, including time played and pace on casino products. You choose which of your products Keep and the promotional lists cover. Casino games are not promoted to unless that has been specifically agreed.",
  ],
  [
    "Is a computer deciding who is a problem gambler?",
    "No. Every flag comes from a written rule you can open, read and adjust, and it says “showing risk markers”, nothing more. An optional assistant can turn a typed question into a list filter. It is off unless your admin switches it on, and it is never shown a player's records.",
  ],
  [
    "Who at Londa can see our data?",
    "Nobody in the ordinary course. Each operator's records are separated by the database itself. If you need help, a support visit is opened for one operator for a limited time, it is logged, and your Settings show each visit.",
  ],
  [
    "Where is the data kept?",
    "A pilot runs on a server in South Africa. The online demo is separate and holds only the sample bookmaker.",
  ],
  [
    "What happens to our data if we stop?",
    "One action exports your records and deletes them, and gives you a certificate of what was removed. The audit log of what was done is kept, and the certificate says so.",
  ],
  ["What does the pilot cost?", "Nothing. It runs for 60 days, and at the end you say yes or no."],
];

const NAV: [string, string][] = [
  ["#week", "How it works"],
  ["#keep", "Keep"],
  ["#protect", "Protect"],
  ["#lock", "The lock"],
  ["#pack", "Evidence"],
  ["#data", "Your data"],
  ["#pilot", "The pilot"],
  ["#questions", "Questions"],
];

export default async function Landing() {
  const session = await getSession();
  const signedIn = Boolean(await getSignedInUser());
  // The platform owner reads no operator's lists: the demo opens on their requests.
  const demo = session ? homeFor(session) : "/desk";
  // The demo exists only where the environment runs on generated data.
  const sample = isSampleData();
  const contact = process.env.LONDA_CONTACT_EMAIL?.trim() || "info@londaza.com";
  const pilotMail = `mailto:${contact}?subject=A%20Londa%20pilot`;

  // The two ways forward, repeated where a reader is ready for them.
  const calls = (where: "hero" | "pilot" | "end") => (
    <div className="flex flex-wrap items-center gap-3">
      {sample ? (
        <LinkButton href={demo} variant="primary" data-testid={where === "hero" ? "open-demo" : `open-demo-${where}`}>
          Open the demo
        </LinkButton>
      ) : null}
      <a href={pilotMail} className={buttonClass(sample ? "secondary" : "primary")} data-testid={where === "hero" ? "ask-pilot" : `ask-pilot-${where}`}>
        Ask about a pilot
      </a>
    </div>
  );

  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-16 px-5 pt-8 pb-16 desk:px-10" data-testid="landing">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex items-center gap-2.5">
          <Mark />
          <span className="text-[18px] font-semibold">Londa</span>
        </div>
        <nav aria-label="On this page" className="order-3 flex w-full flex-wrap gap-x-5 text-[14px] text-ink-2 desk:order-none desk:w-auto">
          {NAV.map(([href, text]) => (
            <a key={href} href={href} className="inline-flex min-h-10 items-center hover:text-ink hover:underline hover:underline-offset-4">
              {text}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {signedIn ? (
            <LinkButton href="/go" variant="secondary" data-testid="open-londa">
              Open Londa
            </LinkButton>
          ) : (
            <LinkButton href="/sign-in" variant={sample ? "quiet" : "secondary"} data-testid="landing-sign-in">
              Sign in
            </LinkButton>
          )}
          {sample && !signedIn ? (
            <LinkButton href={demo} variant="secondary">
              Open the demo
            </LinkButton>
          ) : null}
        </div>
      </header>

      <div className="flex max-w-[820px] flex-col gap-5">
        <Label>Player retention and responsible gambling, for licensed South African bookmakers</Label>
        <h1 className="text-[32px] leading-[1.15] font-semibold tracking-[-0.02em] rail:text-[44px]">
          Every week, know which players are about to leave and which may be coming to harm, with the reason for each.
        </h1>
        <p className="max-w-[680px] text-[17px] leading-[1.55] text-ink-2">
          Londa is the weekly worklist for your retention and compliance teams. It reads the files your betting platform already
          exports and gives you two lists: players to win back and players to look after. Each one comes with a sentence saying
          what the player did, and anyone at risk is kept off every promotion.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {calls("hero")}
          <span className="text-[13px] text-ink-3">
            {sample
              ? "The demo runs on a sample bookmaker. Nothing in it is a real person."
              : "For operators invited to Londa. Your operator admin sends the invitation."}
          </span>
        </div>
        <ul className="flex flex-col gap-x-6 gap-y-1.5 border-t border-rule pt-4 text-[14px] text-ink-2 rail:flex-row rail:flex-wrap" data-testid="hero-facts">
          <li>Nothing to integrate: it reads CSV exports.</li>
          <li>No names, phone numbers or ID numbers: player codes only.</li>
          <li>Londa sends nothing: your team sends from your own tool.</li>
        </ul>
      </div>

      <Shot
        name="desk"
        caption="The Desk on a Monday: the week in one line of figures, then the two lists."
        alt="The Desk for Week 49: players to keep and to protect, side by side, with the locked players and the overdue ones."
      />

      <section id="why" className={cx(BAND, "flex flex-col gap-8")}>
        <div className="flex max-w-[720px] flex-col gap-4">
          <Label>Why it exists</Label>
          <h2 className={H2}>Three questions a bookmaker should be able to answer every Monday</h2>
          <P>
            The answers are already in your platform&rsquo;s records. They are spread over exports nobody has time to read, and
            a monthly report shows them only after the player has gone or the harm is done.
          </P>
        </div>
        <ol className={LEDGER}>
          {QUESTIONS.map(([q, a], i) => (
            <li key={q} className="grid gap-x-10 gap-y-2 border-b border-rule px-5 py-5 last:border-b-0 desk:grid-cols-[40px_minmax(0,5fr)_minmax(0,6fr)]">
              <span className="font-mono text-[13px] text-ink-3">{i + 1}</span>
              <h3 className={H3}>{q}</h3>
              <P>{a}</P>
            </li>
          ))}
        </ol>
      </section>

      <section id="week" className={cx(BAND, "flex flex-col gap-8")} data-testid="how-a-week-goes">
        <div className="flex max-w-[720px] flex-col gap-4">
          <Label>How a week goes</Label>
          <h2 className={H2}>Three steps, every Monday</h2>
        </div>
        <ol className="grid gap-8 rail:grid-cols-3">
          <li className="flex flex-col gap-2 border-t-2 border-rule-strong pt-4">
            <span className="font-mono text-[13px] text-ink-3">1</span>
            <h3 className={H3}>Bring in the week&rsquo;s files</h3>
            <P>
              The exports your platform already makes: players, deposits, withdrawals, bets, bonuses and limits. Whatever the
              columns are called, they are matched once and remembered. Or let a connector fetch them.
            </P>
          </li>
          <li className="flex flex-col gap-2 border-t-2 border-rule-strong pt-4">
            <span className="font-mono text-[13px] text-ink-3">2</span>
            <h3 className={H3}>Londa builds the two lists</h3>
            <P>
              Keep: players whose usual pattern has broken. Protect: players showing risk markers, across every game. Each player
              carries the reason in a sentence, and each rule can be opened and adjusted.
            </P>
          </li>
          <li className="flex flex-col gap-2 border-t-2 border-rule-strong pt-4">
            <span className="font-mono text-[13px] text-ink-3">3</span>
            <h3 className={H3}>Your team acts, and it is on record</h3>
            <P>
              Retention works Keep, the protection officer works Protect against a deadline, and every action is logged. At month
              end the record becomes a signed pack for your board.
            </P>
          </li>
        </ol>
      </section>

      <Split
        id="keep"
        tone="keep"
        label="Keep"
        title="The players about to leave, while there is still time"
        shot={
          <Shot
            name="keep"
            caption="The first rows on Keep."
            alt="Four rows on Keep. Each leads with a sentence about what changed in the player's pattern, then how likely they are to leave and when they were last active."
          />
        }
      >
        <P>
          You have already paid to win these players. Keep measures each one against their own habits, not an average:
          &ldquo;Has not bet for 12 days. Usually bets every day.&rdquo;
        </P>
        <P>
          So your team spends its calls, messages and bonuses on the players who are slipping now, and knows what to say to each.
          A player with no marketing consent stays on the list, marked, with no contact action.
        </P>
      </Split>

      <section className="grid gap-8 desk:grid-cols-2 desk:gap-12" aria-label="What Keep notices, and the message drafts">
        <Signals tone="keep" title="What Keep notices" note="Seven signals. One puts a player on Keep, two or more make it very likely." rows={KEEP_SIGNALS} />
        <div className="flex flex-col gap-6">
          <Shot name="drafts" caption="A draft for each Keep reason, filled from the player's own records." alt="Message drafts in English, one for each Keep reason, each with how to opt out, the age line and the helpline." />
          <div className="flex flex-col gap-2">
            <h3 className={H3}>A message drafted for each reason</h3>
            <P>
              Every draft carries how to opt out, the age line and the national helpline. Staff copy it into your own sending
              tool. Wording in isiZulu, isiXhosa, Afrikaans and Sesotho is used only once a first-language speaker has checked
              it.
            </P>
          </div>
        </div>
      </section>

      <section id="results" className={cx(BAND, "grid gap-8 desk:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] desk:gap-12")}>
        <div className="flex max-w-[540px] flex-col gap-4">
          <Label tone="keep">Results</Label>
          <h2 className={H2}>Did it work? An answer you can take to the board</h2>
          <P>
            It is easy to count the players who came back and call it a win. Some of them would have come back anyway. Londa
            sets a comparison group aside each week, by a fixed rule and not by anyone&rsquo;s choice, and measures the players
            you could contact against it.
          </P>
        </div>
        <Lines rows={RESULTS} />
      </section>

      <Split
        id="protect"
        tone="protect"
        label="Protect"
        title="The players who may be coming to harm, each with a deadline"
        shot={
          <Shot
            name="reasons"
            caption="The first rows on Protect, each overdue by a working day."
            alt="Four rows on Protect. Each leads with a sentence about what the player did, then the level, the lock and the deadline."
          />
        }
      >
        <P>
          Every player carries a sentence written from their own records: &ldquo;Deposits rose three weeks running: R 400, then
          R 650, R 1 100 and R 1 800.&rdquo; There is no score to decode. Each rule can be opened to see exactly when it fires.
        </P>
        <P>
          Three levels, each with a deadline for the first action, counted in South African working days: Watch within five,
          Concern within three, Act now within one. The list says who is overdue, and nothing on Protect is ever used for
          marketing.
        </P>
      </Split>

      <section className="grid gap-8 desk:grid-cols-2 desk:gap-12" aria-label="What Protect notices, and one player's page">
        <Signals
          tone="protect"
          title="What Protect notices"
          note="Fourteen signals. One is Watch. Two, or one marked serious, is Concern, and Concern locks the player."
          rows={PROTECT_SIGNALS}
        />
        <div className="flex flex-col gap-6">
          <Shot
            name="player"
            caption="One player's page: the reason, the rule behind it, the lock, and every deposit, bet and withdrawal."
            alt="The page for player P-90011: locked, on Protect at Concern, with the trace of bets and a cancelled withdrawal beside the reason and the lock."
          />
          <div className="flex flex-col gap-2">
            <h3 className={H3}>One player, the whole story</h3>
            <P>
              The officer sees what the rule saw: the trace of every transaction, deposits per week against the player&rsquo;s
              own usual range, how long they play and on what. Then records what was done: a call, a safer-gambling message, a
              limit offered or set, a break, a referral to the helpline. Each with a note, and none can be edited afterwards.
            </P>
          </div>
        </div>
      </section>

      <Split
        id="lock"
        tone="lock"
        label="The lock"
        title="Nobody at risk gets a promotion"
        shot={
          <Shot
            name="lock"
            caption="A saved promotional list, and who was held back from it and why."
            alt="A saved promotional list and the players held back from it: on Protect at Concern, self-excluded, on a break, with no marketing consent."
          />
        }
      >
        <P>
          A player at Concern on Protect, self-excluded, on a cooling-off break or without marketing consent is held back from
          every promotional list and every export. The list says how many were held back and why.
        </P>
        <P>
          The lock is not a setting someone can forget. Every door out of Londa asks the same question first, and a test tries
          every one of them. Only a protection officer can release a lock, with a written note, and only once the player has been
          clear for 30 days.
        </P>
      </Split>

      <section className="grid gap-8 desk:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] desk:gap-12" aria-label="The check on what was sent">
        <Shot
          name="sent"
          caption="Messages sent: each one that reached a player who was held back when it went out."
          alt="Messages sent: 2 349 messages read, 13 reached a player held back, each listed with the campaign, the channel and why the player was held back."
        />
        <div className="flex max-w-[540px] flex-col gap-6">
          <div className="flex flex-col gap-2">
            <h3 className={H3}>The check on what was sent</h3>
            <P>
              Londa sends nothing, so it checks what did go out. Import the file from your own sending tool and it reads every
              message against how the player stood at that moment, and names each one that should not have gone: the campaign,
              the channel and the reason.
            </P>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className={H3}>The lock, asked from outside</h3>
            <P>
              Your CRM and bonus engine can ask Londa before a promotion goes out: may this player be promoted, yes or no, and
              why. Every question is logged.
            </P>
          </div>
        </div>
      </section>

      <Split
        id="pack"
        label="The evidence pack"
        title="A signed monthly record for your board"
        shot={
          <Shot
            name="pack"
            className="max-w-[560px]"
            caption="The first page of the evidence pack for November 2026, in draft."
            alt="The first page of the evidence pack for November 2026: a summary and the players flagged each week, by level."
          />
        }
      >
        <P>
          Each month, the counts a regulator asks about: players flagged, time from flag to first action, self-exclusions and how
          fast they were applied, promotions withheld, and the rules in force. Counts only: no player can be identified from it.
        </P>
        <P>
          It is generated on the first of the month and waits for your protection officer to sign it. A signed pack never
          changes, and every step that led to it is in an audit log that nobody can edit.
        </P>
        <P>When the question comes, the answer is a document you already have, not a week of pulling reports together.</P>
      </Split>

      <section id="people" className={cx(BAND, "flex flex-col gap-8")}>
        <div className="flex max-w-[720px] flex-col gap-4">
          <Label>Who it is for</Label>
          <h2 className={H2}>What each person gets on a Monday</h2>
          <P>Each role sees its own work and nothing it should not. A viewer reads the figures and can change nothing.</P>
        </div>
        <div className="grid gap-x-12 gap-y-10 rail:grid-cols-2">
          {ROLES.map((r) => (
            <div key={r.role} className="flex flex-col gap-3 border-t-2 border-rule-strong pt-4">
              <h3 className={H3}>{r.role}</h3>
              <p className="text-[14px] text-ink-3">{r.monday}</p>
              <ul className="flex flex-col gap-2">
                {r.gets.map((g) => (
                  <li key={g} className="border-t border-rule pt-2 text-[15px] leading-[1.5] text-ink-2">
                    {g}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section id="rules" className={cx(BAND, "grid gap-8 desk:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] desk:gap-12")}>
        <div className="flex max-w-[540px] flex-col gap-4">
          <Label>The rules</Label>
          <h2 className={H2}>Rules you can read, and move</h2>
          <P>
            Every signal is written out in plain words with its threshold and how many players it flagged this week. Move a
            threshold and Londa shows how last week&rsquo;s lists would have differed before anything is saved.
          </P>
          <P>
            Each change is a new version with a name and a reason beside it, and every list says which version built it. So
            when someone asks why a player was flagged in March, the answer is still there.
          </P>
        </div>
        <Shot name="rules" caption="The Keep signals on the Rules screen." alt="The Rules screen: each Keep signal with what trips it, its threshold, how many players it flagged this week and its switch." />
      </section>

      <section id="files" className={cx(BAND, "grid gap-8 desk:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] desk:gap-12")}>
        <Shot name="imports" caption="Imports: every file, the dates it covers, and any rows set aside." alt="The Imports screen listing nine files with the dates each covers, the rows read, added and set aside, and its status." />
        <div className="flex max-w-[540px] flex-col gap-4">
          <Label>Getting started</Label>
          <h2 className={H2}>Your files, in whatever shape they come</h2>
          <P>
            No integration project. Londa matches columns by what they mean and what the values look like: any date layout, rand
            or cents, commas or semicolons, your own words for products and statuses. You confirm it once, and week two needs no
            clicks.
          </P>
          <P>
            Upload by hand, or have your system drop the files over SFTP and let the week&rsquo;s lists build themselves. If a
            file that is due does not arrive, your admin is told.
          </P>
          <P>A file that carries a name, a phone number, an email address or an ID number is refused before it is read in.</P>
        </div>
      </section>

      <section id="data" className={cx(BAND, "flex flex-col gap-8")} data-testid="your-data">
        <div className="flex max-w-[720px] flex-col gap-4">
          <Label>Your data</Label>
          <h2 className={H2}>Careful with your players&rsquo; records, by design</h2>
        </div>
        <div className="grid gap-x-10 gap-y-8 rail:grid-cols-2 desk:grid-cols-3">
          {DATA.map(([t, d]) => (
            <div key={t} className="flex flex-col gap-2">
              <h3 className={H3}>{t}</h3>
              <P>{d}</P>
            </div>
          ))}
        </div>
      </section>

      <section id="not" className={cx(BAND, "grid gap-8 desk:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] desk:gap-12")}>
        <div className="flex flex-col gap-4">
          <Label>Plainly</Label>
          <h2 className={H2}>What Londa does not do</h2>
          <P>A tool that touches players at risk should be clear about where it stops.</P>
        </div>
        <Lines rows={NOT} wide />
      </section>

      <section id="pilot" className={cx(BAND, "flex flex-col gap-8")} data-testid="pilot">
        <div className="flex max-w-[720px] flex-col gap-4">
          <Label>The pilot</Label>
          <h2 className={H2}>Sixty days, free, on your own players</h2>
          <P>
            We are looking for licensed operators to run Londa for 60 days at no cost and with no commitment after it. This is
            what those days hold. Real player files come in only once a data agreement is signed.
          </P>
        </div>
        <ol className={LEDGER}>
          {PILOT.map(([when, what, how]) => (
            <li key={when} className="grid gap-x-8 gap-y-1 border-b border-rule px-5 py-4 last:border-b-0 desk:grid-cols-[160px_200px_minmax(0,1fr)]">
              <span className="font-mono text-[13px] text-ink-3">{when}</span>
              <h3 className="text-[15px] font-semibold">{what}</h3>
              <p className="text-[14px] leading-[1.5] text-ink-2">{how}</p>
            </li>
          ))}
        </ol>
        {calls("pilot")}
      </section>

      <section id="questions" className={cx(BAND, "grid gap-8 desk:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] desk:gap-12")} data-testid="questions">
        <div className="flex flex-col gap-4">
          <Label>Questions</Label>
          <h2 className={H2}>What operators ask first</h2>
        </div>
        <ul className={LEDGER}>
          {FAQ.map(([q, a]) => (
            <li key={q} className="border-b border-rule px-5 py-2 last:border-b-0">
              <Disclosure summary={<span className="text-left text-[15px] whitespace-normal text-ink">{q}</span>}>
                <p className="max-w-[640px] pb-3 pl-5 text-[14px] leading-[1.55]">{a}</p>
              </Disclosure>
            </li>
          ))}
        </ul>
      </section>

      <section className={cx(BAND, "flex flex-col gap-5")} data-testid="contact">
        <h2 className="max-w-[760px] text-[28px] leading-[1.15] font-semibold tracking-[-0.02em] rail:text-[36px]">
          See it on a sample bookmaker now. Then see it on your own players.
        </h2>
        <p className="max-w-[640px] text-[17px] leading-[1.55] text-ink-2">
          A demo takes 15 minutes. Write to{" "}
          <a href={`mailto:${contact}`} className="font-medium text-blue underline underline-offset-2">
            {contact}
          </a>{" "}
          and we will set a time.
        </p>
        {calls("end")}
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-6 text-[13px] text-ink-3">
        <span className="flex items-center gap-2">
          <Mark />
          Londa. For licensed South African bookmakers.
        </span>
        <span>National Responsible Gambling Programme helpline: 0800 006 008. 18+.</span>
      </footer>
    </main>
  );
}

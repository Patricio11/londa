import type { Metadata } from "next";
import Image from "next/image";
import type { ReactNode } from "react";
import { buttonClass, LinkButton } from "@/components/ui/Button";
import { Mark } from "@/components/ui/Mark";
import { isSampleData } from "@/lib/env";
import { homeFor } from "@/lib/home";
import { getSession, getSignedInUser } from "@/lib/session";

// The landing page (DESIGN.md, Landing page): left-aligned, in the product's own paper and ink,
// every picture a real screen on the sample bookmaker with the ribbon showing. It has to tell a
// bookmaker who has never heard of Londa what it is, who it is for and what a week with it looks
// like, with nobody there to explain. No pricing, no customer logos, no figure that was not measured. The pictures are made by
// scripts/landing-shots.mjs and come in both themes.

export const metadata: Metadata = {
  title: { absolute: "Londa: player retention and responsible gambling for South African bookmakers" },
  description:
    "Each week Londa reads the files your betting platform already exports and gives your team two lists: the players about to leave and the players who may be coming to harm, each with the reason. Anyone at risk is kept off every promotion.",
};

function Shot({ name, alt, width, height, caption }: { name: string; alt: string; width: number; height: number; caption?: string }) {
  return (
    <figure className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-panel border border-rule-strong bg-sheet">
        <Image src={`/landing/${name}-light.png`} alt={alt} width={width} height={height} className="only-light h-auto w-full" priority={name === "desk"} />
        <Image src={`/landing/${name}-dark.png`} alt={alt} width={width} height={height} className="only-dark h-auto w-full" />
      </div>
      <figcaption className="text-[12px] text-ink-3">{caption ?? "Sample data. These players are not real."}</figcaption>
    </figure>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="font-mono text-[12px] tracking-[0.08em] text-ink-3 uppercase">{children}</p>;
}

function Section({ label, title, children, shot }: { label?: string; title: string; children: ReactNode; shot: ReactNode }) {
  return (
    <section className="grid gap-6 border-t border-rule pt-10 desk:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] desk:gap-10">
      <div className="flex max-w-[520px] flex-col gap-3">
        {label ? <Label>{label}</Label> : null}
        <h2 className="text-[22px] leading-tight font-semibold tracking-[-0.01em]">{title}</h2>
        {children}
      </div>
      {shot}
    </section>
  );
}

export default async function Landing() {
  const session = await getSession();
  const signedIn = Boolean(await getSignedInUser());
  // The platform owner reads no operator's lists: the demo opens on their requests.
  const demo = session ? homeFor(session) : "/desk";
  // The demo exists only where the environment runs on generated data.
  const sample = isSampleData();
  const contact = process.env.LONDA_CONTACT_EMAIL?.trim() || "info@londaza.com";

  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-14 px-5 pt-8 pb-20 desk:px-10" data-testid="landing">
      <header className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Mark />
          <span className="text-[18px] font-semibold">Londa</span>
        </div>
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
          {sample ? (
            <LinkButton href={demo} variant="primary" data-testid="open-demo">
              Open the demo
            </LinkButton>
          ) : null}
          <a href={`mailto:${contact}?subject=A%20Londa%20pilot`} className={buttonClass(sample ? "secondary" : "primary")} data-testid="ask-pilot">
            Ask about a pilot
          </a>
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

      <Shot name="desk" width={1280} height={800} alt="The Desk for Week 49: players to keep and to protect, side by side, with the locked players and the overdue ones." />

      <section className="flex flex-col gap-6 border-t border-rule pt-10" data-testid="how-a-week-goes">
        <div className="flex flex-col gap-3">
          <Label>How a week goes</Label>
          <h2 className="text-[22px] leading-tight font-semibold tracking-[-0.01em]">Three steps, every Monday</h2>
        </div>
        <ol className="grid gap-8 rail:grid-cols-3">
          <li className="flex flex-col gap-2">
            <span className="font-mono text-[13px] text-ink-3">1</span>
            <h3 className="text-[17px] font-semibold">Bring in the week&rsquo;s files</h3>
            <p className="text-ink-2">
              The exports your platform already makes: players, deposits, withdrawals, bets, bonuses and limits. Whatever the
              columns are called, they are matched once and remembered.
            </p>
          </li>
          <li className="flex flex-col gap-2">
            <span className="font-mono text-[13px] text-ink-3">2</span>
            <h3 className="text-[17px] font-semibold">Londa builds the two lists</h3>
            <p className="text-ink-2">
              Keep: players whose usual pattern has broken. Protect: players showing risk markers, across every game. Each player
              carries the reason in a sentence, and each rule can be opened and adjusted.
            </p>
          </li>
          <li className="flex flex-col gap-2">
            <span className="font-mono text-[13px] text-ink-3">3</span>
            <h3 className="text-[17px] font-semibold">Your team acts, and it is on record</h3>
            <p className="text-ink-2">
              Retention works Keep, the protection officer works Protect against a deadline, and every action is logged. At month
              end the record becomes a signed pack for your board.
            </p>
          </li>
        </ol>
      </section>

      <Section
        label="Keep"
        title="The players about to leave, while there is still time"
        shot={<Shot name="keep" width={1014} height={246} alt="Four rows on Keep. Each leads with a sentence about what changed in the player's pattern, then how likely they are to leave and when they were last active." />}
      >
        <p className="text-ink-2">
          Each player is measured against their own habits, not an average: &ldquo;Has not bet for 12 days. Usually bets every
          day.&rdquo; Londa drafts a message for each reason, which you can edit, for your team to send from your own tool.
        </p>
        <p className="text-ink-2">
          A comparison group is set aside each week, so the results show what contacting players changed, in your own numbers,
          and not what would have happened anyway.
        </p>
      </Section>

      <Section
        label="Protect"
        title="The players who may be coming to harm, each with a deadline"
        shot={<Shot name="reasons" width={1014} height={371} alt="Four rows on Protect. Each leads with a sentence about what the player did, then the level, the lock and the deadline." />}
      >
        <p className="text-ink-2">
          Every player carries a sentence written from their own records: &ldquo;Deposits rose three weeks running: R 400, then
          R 650, R 1 100 and R 1 800.&rdquo; There is no score to decode. Each rule can be opened to see exactly when it fires.
        </p>
        <p className="text-ink-2">
          Each level has a deadline for the first action, counted in working days, and the list says who is overdue. Nothing on
          Protect is ever used for marketing.
        </p>
      </Section>

      <Section
        label="The lock"
        title="Nobody at risk gets a promotion"
        shot={<Shot name="lock" width={1032} height={518} alt="A saved promotional list and the players held back from it: on Protect at Concern, self-excluded, on a break, with no marketing consent." />}
      >
        <p className="text-ink-2">
          A player at Concern on Protect, self-excluded, on a cooling-off break or without marketing consent is held back from
          every promotional list and every export. The list says how many were held back and why.
        </p>
        <p className="text-ink-2">
          Londa sends nothing. Import what your own tool sent, and it names every message that still reached a player who was held
          back when it went out.
        </p>
      </Section>

      <Section
        label="The evidence pack"
        title="A signed monthly record for your board"
        shot={<Shot name="pack" width={794} height={1123} alt="The first page of the evidence pack for November 2026: a summary and the players flagged each week, by level." />}
      >
        <p className="text-ink-2">
          Each month, the counts a regulator asks about: players flagged, time from flag to first action, self-exclusions and how
          fast they were applied, promotions withheld, and the rules in force. Counts only: no player can be identified from it.
        </p>
        <p className="text-ink-2">
          A protection officer signs it. A signed pack never changes, and every step that led to it is in an audit log that
          nobody can edit.
        </p>
      </Section>

      <section className="grid gap-10 border-t border-rule pt-10 rail:grid-cols-3" data-testid="your-data">
        <div className="flex flex-col gap-2">
          <h2 className="text-[17px] font-semibold">No personal details</h2>
          <p className="text-ink-2">
            Londa works on player codes. A file that carries a name, a phone number or an ID number is refused before it is read
            in. Only you can link a code to a person.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="text-[17px] font-semibold">Yours alone</h2>
          <p className="text-ink-2">
            Each operator&rsquo;s records are walled off by the database itself. Londa&rsquo;s own staff do not see your players
            in the ordinary course. A support visit is logged, and your Settings show each one.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="text-[17px] font-semibold">Everything on record</h2>
          <p className="text-ink-2">
            Every action, every refusal and every automatic lock goes to an audit log with who did it. Nobody can edit it,
            including us.
          </p>
        </div>
      </section>

      <section className="grid gap-10 border-t border-rule pt-10 rail:grid-cols-3">
        <div className="flex flex-col gap-2">
          <h2 className="text-[17px] font-semibold">Who it is for</h2>
          <p className="text-ink-2">
            The retention lead who works the Keep list, the protection officer who works Protect and signs the pack, and the
            operator admin who brings the files in each week.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="text-[17px] font-semibold">How the files get in</h2>
          <p className="text-ink-2">
            CSV files your platform already exports: players, deposits, withdrawals, bets, bonuses and limit changes, and what
            your sending tool sent. Columns are matched once and remembered. A file that carries a name, a phone number or an ID
            number is refused.
          </p>
        </div>
        <div className="flex flex-col gap-2" data-testid="contact">
          <h2 className="text-[17px] font-semibold">Start with a pilot</h2>
          <p className="text-ink-2">
            A free 60-day pilot, with no commitment after it. Ask for a 15-minute demo: write to{" "}
            <a href={`mailto:${contact}`} className="font-medium text-blue underline underline-offset-2">
              {contact}
            </a>
            .
          </p>
        </div>
      </section>
    </main>
  );
}

import type { Metadata } from "next";
import Image from "next/image";
import type { ReactNode } from "react";
import { LinkButton } from "@/components/ui/Button";
import { Mark } from "@/components/ui/Mark";
import { isSampleData } from "@/lib/env";
import { homeFor } from "@/lib/home";
import { getSession, getSignedInUser } from "@/lib/session";

// The landing page (DESIGN.md, Landing page): left-aligned, in the product's own paper and ink,
// every picture a real screen on the sample bookmaker with the ribbon showing. No pricing, no
// customer logos, no figure that was not measured. The pictures are made by
// scripts/landing-shots.mjs and come in both themes.

export const metadata: Metadata = { title: { absolute: "Londa: who may leave, who may be coming to harm, and why" } };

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

function Section({ title, children, shot }: { title: string; children: ReactNode; shot: ReactNode }) {
  return (
    <section className="grid gap-6 border-t border-rule pt-10 desk:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] desk:gap-10">
      <div className="flex max-w-[520px] flex-col gap-3">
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

      <div className="flex max-w-[760px] flex-col gap-5">
        <h1 className="text-[34px] leading-[1.15] font-semibold tracking-[-0.02em] rail:text-[44px]">
          Which players may be about to leave, which may be coming to harm, and why.
        </h1>
        <p className="max-w-[620px] text-[17px] leading-[1.55] text-ink-2">
          Londa reads the files your betting platform already exports, writes what each player did in a sentence, and keeps
          anyone at risk of harm off every promotion. For licensed South African bookmakers.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {sample ? (
            <>
              <LinkButton href={demo} variant="primary" data-testid="open-demo">
                Open the demo
              </LinkButton>
              <span className="text-[13px] text-ink-3">The demo runs on a sample bookmaker. Nothing in it is a real person.</span>
            </>
          ) : (
            <span className="text-[13px] text-ink-3">For operators invited to Londa. Your operator admin sends the invitation.</span>
          )}
        </div>
      </div>

      <Shot name="desk" width={1280} height={800} alt="The Desk for Week 49: players to keep and to protect, side by side, with the locked players and the overdue ones." />

      <Section
        title="The reason comes first"
        shot={<Shot name="reasons" width={1014} height={330} alt="Four rows on Protect. Each leads with a sentence about what the player did, then the level, the lock and the deadline." />}
      >
        <p className="text-ink-2">
          Every player on a list carries a sentence written from their own records: &ldquo;Deposits rose three weeks running: R 400,
          then R 650, R 1 100 and R 1 800.&rdquo; There is no score to decode. Each rule can be opened to see exactly when it fires.
        </p>
        <p className="text-ink-2">
          Keep is for players whose usual pattern has broken. Protect is for players showing risk markers, and each one has a
          deadline for the first action.
        </p>
      </Section>

      <Section
        title="The lock"
        shot={<Shot name="lock" width={1032} height={477} alt="A saved promotional list and the players held back from it: on Protect at Concern, self-excluded, on a break, with no marketing consent." />}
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
        title="The evidence pack"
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
          <h2 className="text-[17px] font-semibold">Get in touch</h2>
          <p className="text-ink-2">
            Write to{" "}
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

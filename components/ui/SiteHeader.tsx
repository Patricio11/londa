"use client";

import * as Radix from "@radix-ui/react-dialog";
import { ArrowRight, X } from "lucide-react";
import { useEffect, useState, type MouseEvent } from "react";
import { buttonClass, LinkButton } from "@/components/ui/Button";
import { ICON_BUTTON_CLASS } from "@/components/ui/IconButton";
import { Mark } from "@/components/ui/Mark";
import { cx } from "@/lib/cx";

// The marketing page's header. It stays at the top of the page as it scrolls and shows which
// part is being read. On a wide screen the parts sit along it. On a phone they fold into a
// contents page: the parts numbered down the ledger's margin, as a book lists its chapters.

export type SitePart = { href: string; text: string; hint: string; tone?: "keep" | "protect" | "lock" };

// The margin mark of the list a part is about: ochre for Keep, clay for Protect, green for the lock.
const TONE = { keep: "bg-ochre", protect: "bg-clay", lock: "bg-lock", plain: "bg-ink" } as const;

/** The menu's sign: the ledger's margin, its dot, and three ruled lines. */
function ContentsSign() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="shrink-0">
      <line x1="5.5" y1="1" x2="5.5" y2="17" stroke="var(--rule-strong)" strokeWidth="1" />
      <circle cx="2.5" cy="4.5" r="1.5" fill="var(--lock)" />
      <line x1="8.5" y1="4.5" x2="17" y2="4.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <line x1="8.5" y1="9" x2="14.5" y2="9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <line x1="8.5" y1="13.5" x2="16" y2="13.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

/** Which part of the page is under the header now. */
function usePartInView(parts: SitePart[]): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    const read = () => {
      const line = 140;
      let found: string | null = null;
      for (const p of parts) {
        const el = document.querySelector(p.href);
        if (el && el.getBoundingClientRect().top <= line) found = p.href;
      }
      setCurrent(found);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, [parts]);
  return current;
}

export function SiteHeader({
  parts,
  signedIn,
  demo,
  pilotMail,
}: {
  parts: SitePart[];
  signedIn: boolean;
  /** Where the demo opens, when this environment has one. */
  demo: string | null;
  pilotMail: string;
}) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const current = usePartInView(parts);

  useEffect(() => {
    const read = () => setScrolled(window.scrollY > 8);
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, []);

  // The contents page closes first, so the page is free to move, and then goes to the part.
  const go = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
    e.preventDefault();
    setOpen(false);
    window.setTimeout(() => {
      history.pushState(null, "", href);
      document.querySelector(href)?.scrollIntoView({ block: "start" });
    }, 0);
  };

  const account = signedIn ? (
    <LinkButton href="/go" variant="secondary" size="sm" data-testid="open-londa">
      Open Londa
    </LinkButton>
  ) : demo ? (
    <LinkButton href={demo} variant="primary" size="sm" data-testid="header-demo">
      Open the demo
    </LinkButton>
  ) : null;

  return (
    <header
      data-testid="site-header"
      data-scrolled={scrolled ? "true" : "false"}
      className={cx(
        "sticky top-[var(--ribbon-h)] z-20 border-b bg-paper transition-colors duration-[120ms] print:static",
        scrolled ? "border-rule" : "border-transparent",
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between gap-4 px-5 desk:px-10">
        <a href="#top" className="flex items-center gap-2.5 rounded-tag" aria-label="Londa, top of the page">
          <Mark />
          <span className="text-[18px] font-semibold">Londa</span>
        </a>

        <nav aria-label="On this page" className="hidden items-center gap-x-0.5 text-[14px] wide:flex">
          {parts.map((p) => {
            const here = current === p.href;
            return (
              <a
                key={p.href}
                href={p.href}
                aria-current={here ? "location" : undefined}
                className={cx(
                  "relative inline-flex h-9 items-center rounded-tag border pr-3 pl-[18px] transition-colors duration-[120ms]",
                  here ? "border-rule-strong bg-sheet font-medium text-ink" : "border-transparent text-ink-2 hover:bg-sheet-2 hover:text-ink",
                )}
              >
                {/* The part being read is entered in the ledger: a sheet, with its mark in the margin. */}
                <span
                  aria-hidden="true"
                  className={cx(
                    "absolute top-1/2 left-2 h-3.5 w-[3px] -translate-y-1/2 rounded-full transition-[opacity,scale] duration-[180ms]",
                    TONE[p.tone ?? "plain"],
                    here ? "scale-y-100 opacity-100" : "scale-y-0 opacity-0",
                  )}
                />
                {p.text}
              </a>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {signedIn ? null : (
            <LinkButton href="/sign-in" variant="quiet" size="sm" className="max-rail:hidden" data-testid="landing-sign-in">
              Sign in
            </LinkButton>
          )}
          {account}
          <Radix.Root open={open} onOpenChange={setOpen}>
            <Radix.Trigger asChild>
              <button
                type="button"
                data-testid="contents-open"
                className="inline-flex h-10 items-center gap-2 rounded-panel border border-rule-strong bg-sheet pr-3 pl-2.5 text-[13px] font-medium text-ink transition-colors duration-[120ms] hover:bg-sheet-2 wide:hidden"
              >
                <ContentsSign />
                Contents
              </button>
            </Radix.Trigger>
            <Radix.Portal>
              <Radix.Overlay className="scrim-in fixed inset-0 z-40 bg-scrim" />
              <Radix.Content
                data-testid="contents"
                aria-describedby={undefined}
                className="contents-in fixed inset-x-0 top-0 z-50 flex max-h-dvh flex-col border-b border-rule-strong bg-sheet shadow-float rail:inset-x-auto rail:top-3 rail:right-3 rail:w-[400px] rail:max-h-[calc(100dvh-24px)] rail:rounded-panel rail:border"
              >
                <div className="flex h-16 shrink-0 items-center justify-between border-b border-rule pr-3 pl-5">
                  <div className="flex items-center gap-2.5">
                    <Mark />
                    <Radix.Title className="text-[18px] font-semibold">Londa</Radix.Title>
                    <span className="ml-1 font-mono text-[11px] tracking-[0.1em] text-ink-3 uppercase">Contents</span>
                  </div>
                  <Radix.Close aria-label="Close" className={ICON_BUTTON_CLASS}>
                    <X size={18} strokeWidth={1.75} aria-hidden="true" />
                  </Radix.Close>
                </div>

                <nav aria-label="On this page" className="min-h-0 flex-1 overflow-y-auto">
                  <ol>
                    {parts.map((p, i) => {
                      const here = current === p.href;
                      return (
                        <li key={p.href} className="border-b border-rule last:border-b-0">
                          <a
                            href={p.href}
                            onClick={(e) => go(e, p.href)}
                            aria-current={here ? "location" : undefined}
                            className="group flex min-h-[58px] items-stretch transition-colors duration-[120ms] hover:bg-sheet-2/70"
                          >
                            <span
                              aria-hidden="true"
                              className={cx(
                                "flex w-12 shrink-0 items-center justify-center border-r border-rule bg-sheet-2 font-mono text-[12px]",
                                here ? "font-medium text-ink" : "text-ink-3",
                              )}
                            >
                              {String(i + 1).padStart(2, "0")}
                            </span>
                            <span className="flex min-w-0 flex-1 flex-col justify-center px-4 py-2">
                              <span className="flex items-center gap-2 text-[16px] leading-tight font-semibold">
                                {p.text}
                                {here ? <span className="font-mono text-[10px] font-medium tracking-[0.1em] text-ink-3 uppercase">You are here</span> : null}
                              </span>
                              <span className="text-[13px] leading-snug text-ink-2">{p.hint}</span>
                            </span>
                            <span className="flex items-center pr-4 text-ink-3 transition-colors duration-[120ms] group-hover:text-blue" aria-hidden="true">
                              <ArrowRight size={16} strokeWidth={1.75} />
                            </span>
                          </a>
                        </li>
                      );
                    })}
                  </ol>
                </nav>

                <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-rule bg-sheet-2 px-5 py-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
                  {demo && !signedIn ? (
                    <LinkButton href={demo} variant="primary" className="flex-1">
                      Open the demo
                    </LinkButton>
                  ) : null}
                  <a href={pilotMail} className={buttonClass(demo && !signedIn ? "secondary" : "primary", "md", "flex-1")}>
                    Ask about a pilot
                  </a>
                  {signedIn ? (
                    <LinkButton href="/go" variant="secondary" className="flex-1">
                      Open Londa
                    </LinkButton>
                  ) : (
                    <LinkButton href="/sign-in" variant="quiet" className="w-full rail:!hidden">
                      Sign in
                    </LinkButton>
                  )}
                </div>
              </Radix.Content>
            </Radix.Portal>
          </Radix.Root>
        </div>
      </div>
    </header>
  );
}

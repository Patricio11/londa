import type { Metadata } from "next";
import { getNewestImport } from "@/db/queries/imports";
import { Tray } from "@/components/Tray";
import { LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/State";
import { getClock } from "@/lib/clock";
import { weekLabel } from "@/lib/format";
import { can } from "@/lib/guard/roles";
import { getSession } from "@/lib/session";
import { resolveWeek } from "@/lib/week";

export const metadata: Metadata = { title: "Desk" };

export default async function DeskPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const session = await getSession();
  if (!session) return null;

  const week = resolveWeek((await searchParams).week, getClock().now());
  const label = weekLabel(week);
  const newest = await getNewestImport(session.org.id);
  const mayImport = can(session.member.roles, "imports.run");

  // Phase 0: the Desk reads the operator and its imports from the database. The lists
  // themselves arrive with the engine (Phases 1 to 4), so with no import this is the empty state.
  return (
    <>
      {newest === null ? (
        <section className="rounded-panel border border-rule bg-sheet px-5 py-4" data-testid="desk-empty">
          <EmptyState
            action={
              mayImport ? (
                <LinkButton href="/imports" variant="primary">
                  Go to Imports
                </LinkButton>
              ) : undefined
            }
          >
            {session.org.name} has no files imported yet. The Keep and Protect lists for {label.week} appear here once
            this week&apos;s files are imported
            {mayImport ? "." : ". Ask your operator admin to import them."}
          </EmptyState>
        </section>
      ) : null}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(440px,100%),1fr))] items-start gap-6">
        <Tray
          title="Keep"
          count="0"
          tone="keep"
          testId="tray-keep"
          description="Players whose usual pattern has broken. They may be about to leave."
        >
          <p className="px-5 py-4 text-ink-2">
            No players to keep for {label.week}, {label.range}.
          </p>
        </Tray>
        <Tray
          title="Protect"
          count="0"
          tone="protect"
          testId="tray-protect"
          description="Players showing risk markers. Each needs a named person to look."
        >
          <p className="px-5 py-4 text-ink-2">
            No players to protect for {label.week}, {label.range}.
          </p>
        </Tray>
      </div>
    </>
  );
}

import { cookies } from "next/headers";
import { Suspense, type ReactNode } from "react";
import { getNewestImport } from "@/db/queries/imports";
import { FreshnessLine } from "@/components/shell/FreshnessLine";
import { Rail } from "@/components/shell/Rail";
import { SkipLink } from "@/components/shell/SkipLink";
import { TabBar } from "@/components/shell/TabBar";
import { TopBar } from "@/components/shell/TopBar";
import type { MenuMember } from "@/components/shell/AccountMenu";
import { BlockedState } from "@/components/ui/State";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { getClock } from "@/lib/clock";
import { formatDateTime } from "@/lib/format";
import { freshnessOf } from "@/lib/freshness";
import { can, ROLE_LABEL } from "@/lib/guard/roles";
import { navFor } from "@/lib/nav";
import { getSession, RAIL_COOKIE } from "@/lib/session";
import type { Member } from "@/db/queries/orgs";
import { weekAt } from "@/lib/week";

function toMenuMember(m: Member): MenuMember {
  return {
    id: m.id,
    displayName: m.displayName,
    initials: m.initials,
    roleLabel: m.roles.map((r) => ROLE_LABEL[r]).join(" and "),
    platform: m.roles.includes("platform_admin"),
  };
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) {
    return (
      <main className="mx-auto max-w-[720px] p-6">
        <BlockedState title="No operator is set up">
          The database has no operator in it. Run <code className="font-mono">npm run db:reset</code> to create the
          sample operator, then reload.
        </BlockedState>
      </main>
    );
  }

  const now = getClock().now();
  const freshness = freshnessOf(await getNewestImport(session.org.id), now);
  const collapsed = (await cookies()).get(RAIL_COOKIE)?.value === "collapsed";
  const nav = navFor(session.member.roles);
  // The platform owner looks after the platform, not an operator's weeks: no week and no import line.
  const operatorWork = can(session.member.roles, "desk.see");

  return (
    <TooltipProvider>
      <SkipLink />
      <div className="flex min-h-[calc(100dvh-var(--ribbon-h))]">
        <Suspense>
          <Rail orgName={session.org.name} items={nav} initiallyCollapsed={collapsed} />
        </Suspense>
        <div className="flex min-w-0 flex-1 flex-col">
          <Suspense>
            <TopBar
              currentWeekId={operatorWork ? weekAt(now).id : null}
              freshness={operatorWork ? <FreshnessLine freshness={freshness} /> : null}
              current={toMenuMember(session.member)}
              members={session.members.map(toMenuMember)}
              canSearchPlayers={can(session.member.roles, "player.open")}
            />
          </Suspense>
          <main id="main" tabIndex={-1} className="flex w-full max-w-[1280px] scroll-mt-[calc(var(--ribbon-h)+64px)] flex-col gap-6 px-4 pt-6 pb-[calc(24px+var(--tabbar-h))] desk:px-6 print:px-0 print:pt-3 print:pb-0">
            {/* On paper the page says whose it is, who printed it and when. */}
            <p className="hidden text-[12px] text-ink-3 print:block" data-testid="print-line">
              {session.org.name}. Printed by {session.member.displayName}, {toMenuMember(session.member).roleLabel}, on{" "}
              {formatDateTime(now)}.
            </p>
            {children}
          </main>
        </div>
      </div>
      <Suspense>
        <TabBar items={nav} />
      </Suspense>
    </TooltipProvider>
  );
}

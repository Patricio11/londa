import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { getNewestImport } from "@/db/queries/imports";
import { FreshnessLine } from "@/components/shell/FreshnessLine";
import { Rail } from "@/components/shell/Rail";
import { SupportBanner } from "@/components/shell/SupportBanner";
import { PilotBanner, ReadOnlyBanner } from "@/components/shell/StandingBanner";
import { daysLeft, daysWords, lastDayOf } from "@/lib/billing/words";
import { SkipLink } from "@/components/shell/SkipLink";
import { TabBar } from "@/components/shell/TabBar";
import { TopBar } from "@/components/shell/TopBar";
import type { MenuMember } from "@/components/shell/AccountMenu";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { getClock } from "@/lib/clock";
import { formatDateTime, formatDayWithYear } from "@/lib/format";
import { freshnessOf } from "@/lib/freshness";
import { can, holds, ROLE_LABEL } from "@/lib/guard/roles";
import { navFor } from "@/lib/nav";
import { GateScreen } from "@/components/auth/GateScreen";
import { getGate, RAIL_COOKIE } from "@/lib/session";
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
  const gate = await getGate();
  if (gate.kind === "signed_out") redirect("/sign-in");
  if (gate.kind === "needs_two_factor") redirect("/account/security");
  if (gate.kind !== "ok") return <GateScreen gate={gate} />;
  const session = gate.session;

  const now = getClock().now();
  const freshness = freshnessOf(await getNewestImport(session.org.id), now);
  const collapsed = (await cookies()).get(RAIL_COOKIE)?.value === "collapsed";
  const nav = navFor(session.member.roles, session.org.kind);
  // The platform owner looks after the platform, not an operator's weeks: no week and no import line.
  const operatorWork = can(session.member.roles, "desk.see");
  const pilotLeft = session.pilotEndsAt ? daysLeft(session.pilotEndsAt, now) : null;

  return (
    <TooltipProvider>
      <SkipLink />
      <div className="flex min-h-[calc(100dvh-var(--ribbon-h))]">
        <Suspense>
          <Rail orgName={session.org.name} items={nav} initiallyCollapsed={collapsed} />
        </Suspense>
        <div className="flex min-w-0 flex-1 flex-col">
          {session.support ? <SupportBanner orgName={session.org.name} by={session.support.by} reason={session.support.reason} expiresAt={session.support.expiresAt} /> : null}
          {session.readOnly ? <ReadOnlyBanner reason={session.readOnly.reason} admin={holds(session.member.roles, "billing.read")} /> : null}
          {pilotLeft !== null && pilotLeft <= 14 && holds(session.member.roles, "billing.read") ? (
            <PilotBanner words={`The pilot ends on ${formatDayWithYear(lastDayOf(session.pilotEndsAt!))}, in ${daysWords(pilotLeft)}. After that Londa is read-only until terms are agreed.`} />
          ) : null}
          <Suspense>
            <TopBar
              currentWeekId={operatorWork ? weekAt(now).id : null}
              freshness={operatorWork ? <FreshnessLine freshness={freshness} /> : null}
              current={toMenuMember(session.member)}
              members={session.demo ? session.members.filter((m) => !m.userId).map(toMenuMember) : []}
              account={session.user ? { email: session.user.email, orgName: session.org.name, operators: session.memberships.map((m) => ({ id: m.org.id, name: m.org.name })), orgId: session.org.id } : null}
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

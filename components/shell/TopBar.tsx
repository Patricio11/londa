"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { AccountMenu, type MenuAccount, type MenuMember } from "@/components/shell/AccountMenu";
import { WeekPicker } from "@/components/shell/WeekPicker";
import { SearchField } from "@/components/ui/SearchField";
import { NAV } from "@/lib/nav";

export function TopBar({
  currentWeekId,
  freshness,
  current,
  members,
  account,
  canSearchPlayers,
}: {
  /** Null for the platform owner, who works on no operator's weeks. */
  currentWeekId: string | null;
  /** The freshness line, rendered on the server. */
  freshness: ReactNode;
  current: MenuMember;
  members: MenuMember[];
  /** The signed-in person. Null in the demo, where the menu is the demo switcher. */
  account: MenuAccount | null;
  /** Search is by player code, so it shows only to a role that may open player records. */
  canSearchPlayers: boolean;
}) {
  const pathname = usePathname();
  const asked = useSearchParams().get("q") ?? "";
  const q = pathname === "/players" ? asked : "";
  const title = NAV.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))?.label ?? "Londa";

  return (
    <header className="sticky top-[var(--ribbon-h)] z-20 flex print:static print:px-0 min-h-14 flex-wrap items-center gap-x-6 gap-y-1 border-b border-rule bg-sheet px-4 py-2 desk:px-6">
      <h1 className="text-[20px] font-semibold tracking-[-0.01em]">{title}</h1>
      {currentWeekId ? <WeekPicker currentWeekId={currentWeekId} /> : null}
      <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-1">
        {freshness}
        {canSearchPlayers ? (
          // Below 821px the Players screen carries its own search box, so the bar stays short.
          <form action="/players" role="search" className="hidden desk:block print:hidden">
            <SearchField key={q} name="q" label="Search by player code" placeholder="Player code" defaultValue={q} slashFocuses className="w-[200px]" />
          </form>
        ) : null}
        <div className="print:hidden">
          <AccountMenu current={current} members={members} account={account} />
        </div>
      </div>
    </header>
  );
}

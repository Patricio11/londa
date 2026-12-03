"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AccountMenu, type MenuMember } from "@/components/shell/AccountMenu";
import { WeekPicker } from "@/components/shell/WeekPicker";
import { NAV } from "@/lib/nav";

export function TopBar({
  currentWeekId,
  freshness,
  current,
  members,
}: {
  currentWeekId: string;
  /** The freshness line, rendered on the server. */
  freshness: ReactNode;
  current: MenuMember;
  members: MenuMember[];
}) {
  const pathname = usePathname();
  const title = NAV.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))?.label ?? "Londa";

  return (
    <header className="no-print sticky top-[var(--ribbon-h)] z-20 flex min-h-14 flex-wrap items-center gap-x-6 gap-y-1 border-b border-rule bg-sheet px-4 py-2 desk:px-6">
      <h1 className="text-[20px] font-semibold tracking-[-0.01em]">{title}</h1>
      <WeekPicker currentWeekId={currentWeekId} />
      <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-1">
        {freshness}
        <AccountMenu current={current} members={members} />
      </div>
    </header>
  );
}

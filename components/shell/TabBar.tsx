"use client";

import Link from "next/link";
import { Ellipsis, Moon, Sun } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { NavIcon } from "@/components/shell/nav-icons";
import { useTheme } from "@/components/shell/use-media";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/Sheet";
import { cx } from "@/lib/cx";
import { NAV_GROUPS, type NavItem } from "@/lib/nav";

const TAB =
  "relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] leading-none transition-colors duration-[120ms]";
const SHEET_ROW = "flex h-12 items-center gap-3 rounded-panel px-3 text-[15px] transition-colors duration-[120ms]";

/**
 * The phone menu (DESIGN.md 5.1): a tab bar on the bottom edge with the first four places a role
 * can go, and More for the rest. Never a hamburger.
 */
export function TabBar({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const week = useSearchParams().get("week");
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useTheme();

  const withWeek = (href: string) => (week ? `${href}?week=${encodeURIComponent(week)}` : href);
  const isActive = (item: NavItem) => pathname === item.href || pathname.startsWith(`${item.href}/`);
  const tabs = items.slice(0, 4);
  const rest = items.slice(4);
  const restActive = rest.some(isActive);
  const nextTheme = theme === "dark" ? "light" : "dark";

  return (
    <nav
      aria-label="Main"
      data-testid="tab-bar"
      className="no-print fixed inset-x-0 bottom-0 z-30 flex border-t border-rule bg-sheet pb-[env(safe-area-inset-bottom)] rail:hidden"
    >
      {tabs.map((item) => {
        const active = isActive(item);
        return (
          <Link
            key={item.id}
            href={withWeek(item.href)}
            aria-current={active ? "page" : undefined}
            className={cx(TAB, active ? "font-medium text-blue" : "text-ink-2")}
          >
            {active ? <span aria-hidden="true" className="absolute inset-x-3 top-0 h-0.5 bg-blue" /> : null}
            <NavIcon id={item.id} />
            <span className="max-w-full truncate px-1">{item.short ?? item.label}</span>
          </Link>
        );
      })}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger className={cx(TAB, restActive ? "font-medium text-blue" : "text-ink-2")}>
          {restActive ? <span aria-hidden="true" className="absolute inset-x-3 top-0 h-0.5 bg-blue" /> : null}
          <Ellipsis size={18} strokeWidth={1.5} aria-hidden="true" />
          <span>More</span>
        </SheetTrigger>
        <SheetContent title="More">
          {NAV_GROUPS.map((group) => {
            const inGroup = rest.filter((item) => item.group === group);
            if (inGroup.length === 0) return null;
            return (
              <div key={group} className="flex flex-col">
                <div className="px-3 pb-1 text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase">{group}</div>
                {inGroup.map((item) => {
                  const active = isActive(item);
                  return (
                    <Link
                      key={item.id}
                      href={withWeek(item.href)}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpen(false)}
                      className={cx(SHEET_ROW, active ? "bg-blue-soft font-medium text-blue" : "text-ink")}
                    >
                      <NavIcon id={item.id} />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            );
          })}
          <div className="border-t border-rule pt-2">
            {/* eslint-disable-next-line no-restricted-syntax -- a sheet row, styled as one, not a default button */}
            <button type="button" onClick={() => setTheme(nextTheme)} className={cx(SHEET_ROW, "w-full text-ink")}>
              {theme === "dark" ? (
                <Sun size={18} strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <Moon size={18} strokeWidth={1.5} aria-hidden="true" />
              )}
              Switch to {nextTheme} theme
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </nav>
  );
}

"use client";

import Link from "next/link";
import { Moon, PanelLeftClose, PanelLeftOpen, Sun } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { NavIcon } from "@/components/shell/nav-icons";
import { useMedia, useTheme } from "@/components/shell/use-media";
import { Mark } from "@/components/ui/Mark";
import { Tooltip } from "@/components/ui/Tooltip";
import { cx } from "@/lib/cx";
import { NAV_GROUPS, type NavItem } from "@/lib/nav";

const ROW =
  "flex h-10 items-center gap-3 rounded-panel px-[11px] text-left transition-colors duration-[120ms]";

export function Rail({
  orgName,
  items,
  initiallyCollapsed,
}: {
  orgName: string;
  items: NavItem[];
  initiallyCollapsed: boolean;
}) {
  const pathname = usePathname();
  const week = useSearchParams().get("week");
  const [collapsed, setCollapsed] = useState(initiallyCollapsed);
  const narrow = useMedia("(max-width: 820px)");
  const iconsOnly = collapsed || narrow;
  const [theme, setTheme] = useTheme();

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `londa_rail=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
  };

  const withWeek = (href: string) => (week ? `${href}?week=${encodeURIComponent(week)}` : href);
  const nextTheme = theme === "dark" ? "light" : "dark";
  const themeLabel = `Switch to ${nextTheme} theme`;

  return (
    <nav
      aria-label="Main"
      data-collapsed={collapsed ? "true" : "false"}
      data-testid="rail"
      className="rail no-print sticky top-[var(--ribbon-h)] flex h-[calc(100dvh-var(--ribbon-h))] shrink-0 flex-col gap-5 overflow-x-hidden overflow-y-auto border-r border-rule bg-sheet px-2 py-4"
    >
      <div className="flex items-center gap-2.5 px-[9px]">
        <Mark />
        <div className="rail-label flex flex-col">
          <span className="text-[16px] leading-tight font-semibold">Londa</span>
          <span className="text-[12px] leading-tight text-ink-3" data-testid="org-name">
            {orgName}
          </span>
        </div>
      </div>

      {NAV_GROUPS.map((group) => {
        const inGroup = items.filter((item) => item.group === group);
        if (inGroup.length === 0) return null;
        return (
          <div key={group} className="flex flex-col gap-0.5">
            <div className="rail-only-wide px-[11px] pb-1.5 text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase">
              {group}
            </div>
            {inGroup.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Tooltip key={item.id} label={item.label} disabled={!iconsOnly}>
                  <Link
                    href={withWeek(item.href)}
                    aria-current={active ? "page" : undefined}
                    aria-label={item.label}
                    className={cx(
                      ROW,
                      active
                        ? "bg-blue-soft font-medium text-blue shadow-[inset_2px_0_0_var(--blue)]"
                        : "text-ink hover:bg-sheet-2",
                    )}
                  >
                    <NavIcon id={item.id} />
                    <span className="rail-label">{item.label}</span>
                  </Link>
                </Tooltip>
              );
            })}
          </div>
        );
      })}

      <div className="mt-auto flex flex-col gap-0.5">
        <Tooltip label={themeLabel} disabled={!iconsOnly}>
          {/* eslint-disable-next-line no-restricted-syntax -- a rail row, styled as one, not a default button */}
          <button
            type="button"
            aria-label={themeLabel}
            onClick={() => setTheme(nextTheme)}
            className={cx(ROW, "text-ink-2 hover:bg-sheet-2 hover:text-ink")}
          >
            {theme === "dark" ? (
              <Sun size={18} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
            ) : (
              <Moon size={18} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
            )}
            <span className="rail-label">{theme === "dark" ? "Light theme" : "Dark theme"}</span>
          </button>
        </Tooltip>
        <Tooltip label={collapsed ? "Open the rail" : "Collapse the rail"} disabled={!iconsOnly}>
          {/* eslint-disable-next-line no-restricted-syntax -- a rail row, styled as one, not a default button */}
          <button
            type="button"
            aria-label={collapsed ? "Open the rail" : "Collapse the rail"}
            aria-expanded={!collapsed}
            onClick={toggle}
            className={cx(ROW, "rail-collapse text-ink-2 hover:bg-sheet-2 hover:text-ink")}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
            ) : (
              <PanelLeftClose size={18} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
            )}
            <span className="rail-label">Collapse</span>
          </button>
        </Tooltip>
      </div>
    </nav>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { switchDemoMember } from "@/app/(app)/actions";
import { Menu, MenuContent, MenuLabel, MenuNote, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/Menu";

export interface MenuMember {
  id: string;
  displayName: string;
  initials: string;
  roleLabel: string;
  /** The platform owner: listed apart, under Platform. */
  platform?: boolean;
}

/** Part A only: a demo switcher in place of sign-in, labelled as one. */
export function AccountMenu({ current, members }: { current: MenuMember; members: MenuMember[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const choose = (id: string) => {
    if (id === current.id) return;
    startTransition(async () => {
      await switchDemoMember(id);
      router.refresh();
    });
  };

  return (
    <Menu>
      <MenuTrigger
        aria-label={`Demo role: ${current.displayName}, ${current.roleLabel}. Change who you are.`}
        data-testid="account-menu"
        disabled={pending}
        className="flex h-10 items-center gap-2.5 rounded-panel pr-2 pl-1 text-left transition-colors duration-[120ms] hover:bg-sheet-2 disabled:opacity-60"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-rule-strong bg-sheet-2 text-[12px] font-medium">
          {current.initials}
        </span>
        <span className="hidden flex-col leading-tight sm:flex">
          <span className="text-[13px] font-medium">{current.displayName}</span>
          <span className="text-[12px] text-ink-3" data-testid="current-role">
            {current.roleLabel}
          </span>
        </span>
      </MenuTrigger>
      <MenuContent>
        <MenuLabel>Demo role switcher</MenuLabel>
        <MenuNote>This demo has no sign-in. Choose which member of staff you are.</MenuNote>
        <MenuRadioGroup value={current.id} onValueChange={choose}>
          {members.filter((m) => !m.platform).map((m) => (
            <MenuRadioItem key={m.id} value={m.id}>
              <span className="flex flex-col py-1 leading-tight">
                <span>{m.displayName}</span>
                <span className="text-[12px] text-ink-3">{m.roleLabel}</span>
              </span>
            </MenuRadioItem>
          ))}
          {members.some((m) => m.platform) ? <MenuLabel>Platform</MenuLabel> : null}
          {members.filter((m) => m.platform).map((m) => (
            <MenuRadioItem key={m.id} value={m.id}>
              <span className="flex flex-col py-1 leading-tight">
                <span>{m.displayName}</span>
                <span className="text-[12px] text-ink-3">{m.roleLabel}</span>
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

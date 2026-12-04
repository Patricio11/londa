"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { signOutAction, switchOrgAction } from "@/app/(auth)/actions";
import { switchDemoMember } from "@/app/(app)/actions";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuNote, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "@/components/ui/Menu";

export interface MenuMember {
  id: string;
  displayName: string;
  initials: string;
  roleLabel: string;
  /** The platform owner: listed apart, under Platform. */
  platform?: boolean;
}

export interface MenuAccount {
  email: string;
  orgId: string;
  orgName: string;
  /** Every operator the person is staff at. */
  operators: Array<{ id: string; name: string }>;
}

function Who({ m }: { m: MenuMember }) {
  return (
    <span className="flex flex-col py-1 leading-tight">
      <span>{m.displayName}</span>
      <span className="text-[12px] text-ink-3">{m.roleLabel}</span>
    </span>
  );
}

/**
 * The account menu. Signed in, it names the account, moves between operators and signs out. In
 * the demo (sample data, nobody signed in) it is the demo switcher instead, labelled as one.
 */
export function AccountMenu({ current, members, account }: { current: MenuMember; members: MenuMember[]; account: MenuAccount | null }) {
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
        data-testid="account-menu"
        disabled={pending}
        className="flex h-10 items-center gap-2.5 rounded-panel pr-2 pl-1 text-left transition-colors duration-[120ms] hover:bg-sheet-2 disabled:opacity-60"
      >
        <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full border border-rule-strong bg-sheet-2 text-[12px] font-medium">
          {current.initials}
        </span>
        <span className="hidden flex-col leading-tight sm:flex">
          <span className="text-[13px] font-medium">{current.displayName}</span>{" "}
          <span className="text-[12px] text-ink-3" data-testid="current-role">
            {current.roleLabel}
          </span>
        </span>
        {/* The name is the words on the button, so a voice user can say what they see. On a phone only the initials show. */}
        <span className="sr-only sm:hidden">{current.displayName} {current.roleLabel}</span>
        <span className="sr-only">{account ? ", account" : ", demo role: change who you are"}</span>
      </MenuTrigger>
      {account ? (
        <MenuContent>
          <MenuLabel>Signed in</MenuLabel>
          <MenuNote>
            <span data-testid="signed-in-email">{account.email}</span>, at {account.orgName}.
          </MenuNote>
          {account.operators.length > 1 ? (
            <>
              <MenuSeparator />
              <MenuLabel>Operator</MenuLabel>
              <MenuRadioGroup value={account.orgId} onValueChange={(id) => startTransition(() => switchOrgAction(id))}>
                {account.operators.map((o) => (
                  <MenuRadioItem key={o.id} value={o.id}>
                    {o.name}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </>
          ) : null}
          <MenuSeparator />
          <MenuItem onSelect={() => router.push("/account/security")}>Sign-in security</MenuItem>
          <MenuItem data-testid="menu-sign-out" onSelect={() => startTransition(() => signOutAction())}>
            Sign out
          </MenuItem>
        </MenuContent>
      ) : (
        <MenuContent>
          <MenuLabel>Demo role switcher</MenuLabel>
          <MenuNote>This demo needs no sign-in. Choose which member of staff you are.</MenuNote>
          <MenuRadioGroup value={current.id} onValueChange={choose}>
            {members.filter((m) => !m.platform).map((m) => (
              <MenuRadioItem key={m.id} value={m.id}>
                <Who m={m} />
              </MenuRadioItem>
            ))}
            {members.some((m) => m.platform) ? <MenuLabel>Platform</MenuLabel> : null}
            {members.filter((m) => m.platform).map((m) => (
              <MenuRadioItem key={m.id} value={m.id}>
                <Who m={m} />
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          <MenuSeparator />
          <MenuItem onSelect={() => router.push("/sign-in")}>Sign in with an account</MenuItem>
        </MenuContent>
      )}
    </Menu>
  );
}

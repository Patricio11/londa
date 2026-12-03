"use client";

import * as Radix from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cx } from "@/lib/cx";

export const Menu = Radix.Root;
export const MenuTrigger = Radix.Trigger;
export const MenuRadioGroup = Radix.RadioGroup;

export function MenuContent({ className, children, ...rest }: ComponentProps<typeof Radix.Content>) {
  return (
    <Radix.Portal>
      <Radix.Content
        sideOffset={8}
        align="end"
        className={cx(
          "z-50 min-w-[240px] rounded-panel border border-rule-strong bg-sheet p-1 text-[14px] text-ink shadow-float",
          className,
        )}
        {...rest}
      >
        {children}
      </Radix.Content>
    </Radix.Portal>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <Radix.Label className="px-3 pt-2 pb-1 text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase">
      {children}
    </Radix.Label>
  );
}

export function MenuNote({ children }: { children: ReactNode }) {
  return <p className="max-w-[280px] px-3 pb-2 text-[12px] text-ink-2">{children}</p>;
}

export function MenuSeparator() {
  return <Radix.Separator className="my-1 h-px bg-rule" />;
}

const ITEM =
  "flex min-h-10 items-center gap-2 rounded-tag px-3 outline-none select-none " +
  "data-[highlighted]:bg-blue-soft data-[highlighted]:text-blue data-[disabled]:opacity-50";

export function MenuItem({ className, ...rest }: ComponentProps<typeof Radix.Item>) {
  return <Radix.Item className={cx(ITEM, className)} {...rest} />;
}

export function MenuRadioItem({ className, children, ...rest }: ComponentProps<typeof Radix.RadioItem>) {
  return (
    <Radix.RadioItem className={cx(ITEM, "pl-2", className)} {...rest}>
      <span className="flex w-4 shrink-0 justify-center">
        <Radix.ItemIndicator>
          <Check size={16} strokeWidth={1.5} aria-hidden="true" />
        </Radix.ItemIndicator>
      </span>
      {children}
    </Radix.RadioItem>
  );
}

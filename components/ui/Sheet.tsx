"use client";

import * as Radix from "@radix-ui/react-dialog";
import type { ReactNode } from "react";

export const Sheet = Radix.Root;
export const SheetTrigger = Radix.Trigger;
export const SheetClose = Radix.Close;

/** A panel that rises from the bottom edge on a phone. Focus is trapped while it is open. */
export function SheetContent({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Radix.Portal>
      <Radix.Overlay className="fixed inset-0 z-40 bg-ink/40" />
      <Radix.Content
        aria-describedby={undefined}
        className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col gap-3 overflow-y-auto rounded-t-[8px] border-t border-rule bg-sheet px-3 pt-2 pb-[calc(12px+env(safe-area-inset-bottom))] shadow-float"
      >
        <div aria-hidden="true" className="mx-auto h-1 w-9 rounded-full bg-rule-strong" />
        <Radix.Title className="px-2 text-[15px] font-semibold">{title}</Radix.Title>
        {children}
      </Radix.Content>
    </Radix.Portal>
  );
}
